#!/usr/bin/env python3
"""Pull request checks and plugin releases.

    release.py check --branch <name> [--base <ref>]   read-only validation
    release.py release [--dry-run]                    run on main by CD only

Each plugin is released as <plugin>--v<version>. A run that releases every registered
plugin also releases the marketplace as v<version>. Every release carries plugin ZIPs.
The policy this implements is in AGENTS.md, "Versioning and releases".
"""
import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

BUMPS = {
    "feature": "minor",
    "fix": "patch",
    "breaking": "major",
    "refactor": "patch",
    "chore": "patch",
    "docs": None,
    "test": None,
}
ORDER = ("patch", "minor", "major")
BRANCH_RE = re.compile(r"(%s)/[a-z0-9]+(-[a-z0-9]+)*" % "|".join(BUMPS))
SEMVER_RE = re.compile(r"(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)")
FIRST_VERSION = "1.0.0"
MARKETPLACE = ".claude-plugin/marketplace.json"
# Never put in a ZIP, wherever they sit inside a plugin.
UNPACKAGED_DIRS = {"tests", "test", "__tests__", "__pycache__", "node_modules", "coverage"}
UNPACKAGED_FILES = re.compile(
    r"\.DS_Store|\.env(\..*)?|\.npmrc|\.netrc|credentials\.json|id_(rsa|ecdsa|ed25519)(\.pub)?"
    r"|tsconfig(\..*)?\.json|.*\.(pem|key|p12|pfx|log|pyc)|.*\.(test|spec)\.[cm]?[jt]sx?"
)


class ReleaseError(Exception):
    pass


def run(*args, stdin=None):
    done = subprocess.run(args, input=stdin, capture_output=True, text=True)
    if done.returncode:
        raise ReleaseError("`%s` failed: %s" % (" ".join(args), done.stderr.strip()))
    return done.stdout


def git(*args, stdin=None):
    return run("git", *args, stdin=stdin)


def branch_type(branch):
    match = BRANCH_RE.fullmatch(branch)
    return match.group(1) if match else None


def distributable(path):
    """Whether a change to this repository path changes what a plugin ships."""
    parts = path.split("/")
    if len(parts) < 3 or parts[0] != "plugins":
        return False
    rest = parts[2:]
    return rest[0] not in ("tests", "docs") and "/".join(rest) not in (
        "README.md",
        "CHANGELOG.md",
        "tsconfig.json",
    )


def bump(version, level):
    major, minor, patch = (int(part) for part in version.split("."))
    if level == "major":
        return "%d.0.0" % (major + 1)
    if level == "minor":
        return "%d.%d.0" % (major, minor + 1)
    return "%d.%d.%d" % (major, minor, patch + 1)


def manifest_path(name):
    return "plugins/%s/.claude-plugin/plugin.json" % name


def readme_row(name):
    link = re.escape("[%s](plugins/%s)" % (name, name))
    return re.compile(r"(^\|\s*%s v)([^\s|]+)" % link, re.MULTILINE)


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def plugin_names():
    return [entry["name"] for entry in read_json(MARKETPLACE)["plugins"]]


# Pull request checks


def syntax_errors():
    errors = []
    for path in git("ls-files", "*.json", "*.yml", "*.yaml").splitlines():
        try:
            if path.endswith(".json"):
                read_json(path)
            else:
                import yaml  # preinstalled on GitHub's Ubuntu runners

                list(yaml.safe_load_all(Path(path).read_text(encoding="utf-8")))
        except ImportError:
            return errors + ["PyYAML is needed to check YAML: pip install pyyaml"]
        except Exception as error:
            errors.append("%s: invalid syntax: %s" % (path, " ".join(str(error).split())))
    return errors


def structure_errors():
    try:
        entries = read_json(MARKETPLACE)["plugins"]
        assert isinstance(entries, list)
    except Exception:
        return ['%s: must be valid JSON with a "plugins" list' % MARKETPLACE]
    errors, listed = [], set()
    for entry in entries:
        name = entry.get("name") if isinstance(entry, dict) else None
        if not isinstance(name, str) or not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", name):
            errors.append("%s: every plugin needs a lowercase kebab-case name" % MARKETPLACE)
            continue
        if name in listed:
            errors.append("%s: %s is listed twice" % (MARKETPLACE, name))
        listed.add(name)
        if entry.get("source") != "./plugins/%s" % name:
            errors.append('%s: %s must have source "./plugins/%s"' % (MARKETPLACE, name, name))
        if "version" in entry:
            errors.append("%s: remove the version of %s; plugin.json holds it" % (MARKETPLACE, name))
        errors += plugin_errors(name)
    for folder in sorted(Path("plugins").glob("*")):
        if folder.is_dir() and folder.name not in listed:
            errors.append("plugins/%s is not listed in %s" % (folder.name, MARKETPLACE))
    return errors


def plugin_errors(name):
    path = manifest_path(name)
    try:
        manifest = read_json(path)
        assert isinstance(manifest, dict)
    except Exception:
        return ["%s: missing or not a JSON object" % path]
    errors = []
    if manifest.get("name") != name:
        errors.append('%s: "name" must be "%s"' % (path, name))
    for field in ("description", "license"):
        if not manifest.get(field):
            errors.append('%s: "%s" is required' % (path, field))
    if not (isinstance(manifest.get("author"), dict) and manifest["author"].get("name")):
        errors.append('%s: "author.name" is required' % path)
    if not SEMVER_RE.fullmatch(str(manifest.get("version", ""))):
        errors.append('%s: "version" must be MAJOR.MINOR.PATCH' % path)
    root = Path("plugins", name)
    if not (root / "README.md").is_file():
        errors.append("plugins/%s/README.md is missing" % name)
    hooks = root / "hooks" / "hooks.json"
    if hooks.is_file():
        try:
            modules = read_json(hooks).get("modules", [])
        except Exception:
            modules = []  # reported by the syntax check
        for module in modules:
            if not (hooks.parent / module).is_file():
                errors.append("%s: module %s does not exist" % (hooks.as_posix(), module))
    return errors


def readme_errors():
    errors = []
    readme = Path("README.md").read_text(encoding="utf-8")
    for name in plugin_names():
        version = read_json(manifest_path(name)).get("version")
        row = readme_row(name).search(readme)
        if not row:
            errors.append(
                "README.md: add a table row starting `| [%s](plugins/%s) v%s |`" % (name, name, version)
            )
        elif row.group(2) != version:
            errors.append(
                "README.md: %s is shown as v%s but plugin.json says %s. Versions are changed by the "
                "release workflow only." % (name, row.group(2), version)
            )
    return errors


def change_errors(branch, base):
    """Rules about what this branch changed compared with its base."""
    errors = []
    changed = git("diff", "--name-only", "--no-renames", base, "HEAD").splitlines()
    kind = branch_type(branch)
    shipped = [path for path in changed if distributable(path)]
    if kind and BUMPS[kind] is None and shipped:
        errors.append(
            "A %s/ branch releases nothing, but it changes plugin files: %s. Use feature/, fix/, "
            "breaking/, refactor/ or chore/." % (kind, ", ".join(shipped))
        )
    existing = set(git("ls-tree", "-r", "--name-only", base).splitlines())
    for name in plugin_names():
        path = manifest_path(name)
        version = read_json(path).get("version")
        if path not in existing:
            if version != FIRST_VERSION:
                errors.append('%s: a new plugin starts at "%s"' % (path, FIRST_VERSION))
            continue
        before = json.loads(git("show", "%s:%s" % (base, path))).get("version")
        if version != before:
            errors.append(
                "%s: version changed from %s to %s. Put it back; the release workflow sets versions "
                "on main." % (path, before, version)
            )
    return errors


def check(branch, base):
    errors = []
    if not branch_type(branch):
        errors.append(
            'Branch "%s" is not allowed. Use <type>/<short-kebab-case-name>, where type is one of: %s.'
            % (branch, ", ".join(BUMPS))
        )
    errors += syntax_errors()
    broken = structure_errors()
    errors += broken
    if not broken:
        errors += readme_errors() + change_errors(branch, base)
    return errors


# Releases


def tags_with(prefix):
    """The (version, tag) pairs of the tags named <prefix><version>, oldest version first."""
    found = []
    for tag in git("tag", "--list", prefix + "*").splitlines():
        version = tag[len(prefix) :]
        if SEMVER_RE.fullmatch(version):
            found.append((tuple(map(int, version.split("."))), version, tag))
    return [(version, tag) for _, version, tag in sorted(found)]


def version_tags(name):
    """This plugin's release tags.

    Named <plugin>--v<version>, as Claude Code resolves plugin versions from tags.
    """
    return tags_with("%s--v" % name)


def marketplace_tags():
    """The global release tags, named v<version>."""
    return tags_with("v")


def find_pr(sha):
    """The pull request whose merge produced this commit on main, or None."""
    repo = os.environ["GITHUB_REPOSITORY"]
    pulls = json.loads(run("gh", "api", "repos/%s/commits/%s/pulls" % (repo, sha)))
    for pull in pulls:
        if (
            pull.get("merged_at")
            and pull.get("merge_commit_sha") == sha
            and pull["base"]["ref"] == "main"
        ):
            return {"number": pull["number"], "title": pull["title"], "branch": pull["head"]["ref"]}
    return None


def plan_release(name, errors):
    """The next release of one plugin as (version, notes, level), or None."""
    manifest = read_json(manifest_path(name))
    tags = version_tags(name)
    if not tags:
        notes = "First release of %s.\n\n%s\n" % (name, manifest["description"])
        return FIRST_VERSION, notes, None
    last, tag = tags[-1]
    if manifest["version"] != last:
        errors.append(
            "%s: plugin.json says %s but the last release tag is %s" % (name, manifest["version"], tag)
        )
        return None
    git("merge-base", "--is-ancestor", tag, "HEAD")
    log = git("log", "--first-parent", "--format=%H", "%s..HEAD" % tag, "--", "plugins/%s" % name)
    levels, lines = [], []
    for sha in reversed(log.split()):
        files = git(
            "diff", "--name-only", "--no-renames", sha + "^1", sha, "--", "plugins/%s" % name
        ).splitlines()
        if not any(distributable(path) for path in files):
            continue
        pull = find_pr(sha)
        if pull is None:
            errors.append("%s: no merged pull request found for %s" % (name, sha))
            continue
        kind = branch_type(pull["branch"])
        if kind is None:
            errors.append(
                "%s: pull request #%d comes from %r, which has no known branch type"
                % (name, pull["number"], pull["branch"])
            )
        elif BUMPS[kind]:
            levels.append(BUMPS[kind])
            lines.append("- %s (#%d)" % (pull["title"], pull["number"]))
    if not levels:
        return None
    level = max(levels, key=ORDER.index)
    return bump(last, level), "\n".join(lines) + "\n", level


def plan_marketplace(plan):
    """The next global version, or None.

    The first run that has no global tag sets the marketplace to 1.0.0. After that, only
    a run that releases every registered plugin makes a global release, with the highest
    of their bumps (minor if all of them are new).
    """
    names = plugin_names()
    if not names:
        return None
    tags = marketplace_tags()
    if not tags:
        return FIRST_VERSION
    if any(name not in plan for name in names):
        return None
    last, tag = tags[-1]
    git("merge-base", "--is-ancestor", tag, "HEAD")
    levels = [level for _, _, level in plan.values() if level]
    return bump(last, max(levels, key=ORDER.index) if levels else "minor")


def marketplace_notes(version, plan):
    lines = ["Marketplace v%s." % version, ""]
    for name in plugin_names():
        lines.append("- %s v%s" % (name, read_json(manifest_path(name))["version"]))
    for name, (released, notes, _) in plan.items():
        lines += ["", "## %s v%s" % (name, released), "", notes.strip()]
    return "\n".join(lines) + "\n"


def set_version(path, pattern, version):
    text = Path(path).read_text(encoding="utf-8")
    text, count = pattern.subn(lambda match: match.group(1) + version + match.group(3), text, count=1)
    if not count:
        raise ReleaseError("%s: could not find the version to update" % path)
    Path(path).write_text(text, encoding="utf-8")


def write_versions(plan):
    for name, (version, _, _) in plan.items():
        set_version(manifest_path(name), re.compile(r'("version"\s*:\s*")([^"]*)(")'), version)
        row = readme_row(name).pattern + r"()"
        set_version("README.md", re.compile(row, re.MULTILINE), version)
        # The manual download example names a ZIP; keep it on the released one.
        readme = Path("README.md")
        zips = r"(?<![a-z0-9-])(%s--v)\d+\.\d+\.\d+(?=\.zip)" % re.escape(name)
        text = re.sub(zips, lambda match: match.group(1) + version, readme.read_text(encoding="utf-8"))
        readme.write_text(text, encoding="utf-8")


def file_at(ref, path):
    return git("show", "%s:%s" % (ref, path))


def packaged(path):
    """Whether a file, given relative to its plugin folder, belongs in the plugin's ZIP."""
    parts = path.split("/")
    return not (
        UNPACKAGED_DIRS.intersection(parts[:-1])
        or parts[:2] == [".claude-plugin", "types"]  # generated when a mod loads
        or UNPACKAGED_FILES.fullmatch(parts[-1])
    )


def asset_name(ref, name):
    version = json.loads(file_at(ref, manifest_path(name)))["version"]
    return "%s--v%s.zip" % (name, version)


def build_zip(ref, name, folder):
    """The ZIP of one plugin as committed at `ref`, with the plugin folder as its root."""
    target = Path(folder, asset_name(ref, name))
    listed = git("ls-tree", "-r", "-z", "--name-only", "%s:plugins/%s" % (ref, name))
    files = [path for path in listed.split("\0") if path and packaged(path)]
    git("archive", "--format=zip", "--output=%s" % target, "%s:plugins/%s" % (ref, name), *files)
    if "LICENSE" not in files and git("ls-tree", "--name-only", ref, "--", "LICENSE").strip():
        with zipfile.ZipFile(target, "a", zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("LICENSE", file_at(ref, "LICENSE"))
    return target


def released_assets():
    """Every GitHub Release as {tag: {asset name: upload state}}."""
    out = run(
        "gh", "api", "--paginate", "repos/%s/releases" % os.environ["GITHUB_REPOSITORY"],
        "--jq", ".[] | {tag_name, assets: [.assets[] | {name, state}]}",
    )
    releases = (json.loads(line) for line in out.splitlines())
    return {
        release["tag_name"]: {asset["name"]: asset["state"] for asset in release["assets"]}
        for release in releases
    }


def create_release(tag, title, notes):
    run("gh", "release", "create", tag, "--verify-tag", "--title", title, "--notes-file", "-", stdin=notes)


def upload_asset(tag, path, replace):
    # `replace` is only for the remains of an upload that never completed.
    run("gh", "release", "upload", tag, str(path), *(["--clobber"] if replace else []))


def wanted_releases():
    """(tag, title, plugins to attach) for every release tag, global releases last."""
    for name in plugin_names():
        for version, tag in version_tags(name):
            yield tag, "%s v%s" % (name, version), [name]
    for _, tag in marketplace_tags():
        # The plugins that were registered when it was released, not those of today.
        entries = json.loads(file_at(tag, MARKETPLACE))["plugins"]
        yield tag, tag, [entry["name"] for entry in entries]


def publish():
    """Create the missing GitHub Releases and upload the missing ZIPs."""
    done = released_assets()
    for tag, title, names in wanted_releases():
        if tag not in done:
            create_release(tag, title, git("tag", "--list", "--format=%(contents)", tag))
            print("Published %s" % tag)
        have = done.get(tag, {})
        with tempfile.TemporaryDirectory() as folder:
            for name in names:
                asset = asset_name(tag, name)
                if have.get(asset) != "uploaded":
                    upload_asset(tag, build_zip(tag, name, folder), asset in have)
                    print("Uploaded %s to %s" % (asset, tag))


def release(dry_run=False):
    if not dry_run:
        publish()  # finishes a run that pushed its tags and then failed
    errors, plan = [], {}
    for name in plugin_names():
        planned = plan_release(name, errors)
        if planned:
            plan[name] = planned
    if errors:
        raise ReleaseError("Nothing was released:\n" + "\n".join(errors))
    marketplace = plan_marketplace(plan)
    if not plan and not marketplace:
        print("Nothing to release.")
        return
    for name, (version, notes, _) in plan.items():
        print("%s v%s\n%s" % (name, version, notes))
    if marketplace:
        print("Marketplace v%s" % marketplace)
    if dry_run:
        return
    write_versions(plan)
    git("add", "README.md", *[manifest_path(name) for name in plan])
    released = ["%s %s" % (name, version) for name, (version, _, _) in plan.items()]
    if marketplace:
        released.append("v%s" % marketplace)
    if git("status", "--porcelain", "--untracked-files=no").strip():
        git("commit", "-m", "chore(release): %s [skip ci]" % ", ".join(released))
    annotations = {"%s--v%s" % (name, version): notes for name, (version, notes, _) in plan.items()}
    if marketplace:
        annotations["v%s" % marketplace] = marketplace_notes(marketplace, plan)
    for tag, notes in annotations.items():
        git("tag", "--annotate", "--cleanup=verbatim", "--file=-", tag, stdin=notes)
    # All or nothing: a rejected push leaves no commit and no tag behind.
    git("push", "--atomic", "origin", "HEAD:refs/heads/main", *["refs/tags/" + tag for tag in annotations])
    publish()


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(dest="command", required=True)
    checking = commands.add_parser("check")
    checking.add_argument("--branch", required=True)
    checking.add_argument("--base", default="origin/main")
    releasing = commands.add_parser("release")
    releasing.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    try:
        if args.command == "release":
            release(args.dry_run)
            return 0
        errors = check(args.branch, args.base)
    except ReleaseError as error:
        errors = [str(error)]
    for error in errors:
        # An annotation in GitHub Actions, a plain line elsewhere.
        prefix = "::error::" if os.environ.get("GITHUB_ACTIONS") else "error: "
        print(prefix + error.replace("%", "%25").replace("\n", "%0A" if prefix == "::error::" else "\n"))
    if not errors:
        print("All checks passed.")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
