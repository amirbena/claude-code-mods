"""Tests for release.py against throwaway git repositories."""
import contextlib
import io
import json
import os
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

import release


class Pure(unittest.TestCase):
    def test_branch_names(self):
        for good in ("feature/a", "fix/a-b2", "breaking/x", "refactor/x", "docs/x", "test/x", "chore/x"):
            self.assertIsNotNone(release.branch_type(good), good)
        for bad in ("main", "claude/x", "feat/x", "feature/", "feature/A", "feature/a_b",
                    "feature/a--b", "feature/a/b", "fix/a-"):
            self.assertIsNone(release.branch_type(bad), bad)

    def test_version_calculation(self):
        self.assertEqual(release.bump("1.2.3", "patch"), "1.2.4")
        self.assertEqual(release.bump("1.2.3", "minor"), "1.3.0")
        self.assertEqual(release.bump("1.2.3", "major"), "2.0.0")

    def test_distributable(self):
        for path in ("plugins/a/hooks/register.tsx", "plugins/a/types/index.d.ts",
                     "plugins/a/.claude-plugin/plugin.json", "plugins/a/commands/x.md"):
            self.assertTrue(release.distributable(path), path)
        for path in ("plugins/a/README.md", "plugins/a/tests/x.test.tsx", "plugins/a/tsconfig.json",
                     "README.md", "scripts/release.py", ".github/workflows/ci.yml"):
            self.assertFalse(release.distributable(path), path)


class Repo(unittest.TestCase):
    """A repository with plugins `one` and `two`, and a bare `origin`."""

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.addCleanup(os.chdir, os.getcwd())
        env = mock.patch.dict(os.environ, {
            "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.com",
            "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.com",
            "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1",
        })
        env.start()
        self.addCleanup(env.stop)
        origin = os.path.join(temp.name, "origin.git")
        release.git("init", "--quiet", "--bare", "--initial-branch=main", origin)
        os.chdir(temp.name)
        release.git("clone", "--quiet", origin, "work")
        os.chdir("work")

        self.pulls, self.releases, self.titles, self.assets = {}, {}, {}, {}
        self.uploads, self.real_released_assets = [], release.released_assets
        for name, value in (
            ("find_pr", self.pulls.get),
            ("released_assets", self.fake_released_assets),
            ("create_release", self.fake_create_release),
            ("upload_asset", self.fake_upload_asset),
        ):
            patch = mock.patch.object(release, name, value)
            patch.start()
            self.addCleanup(patch.stop)

        self.write(release.MARKETPLACE, json.dumps({"plugins": [
            {"name": name, "source": "./plugins/%s" % name} for name in ("one", "two")]}))
        rows = ""
        for name in ("one", "two"):
            self.write(release.manifest_path(name), json.dumps({
                "name": name, "version": "0.3.0", "description": "Does %s" % name,
                "author": {"name": "a"}, "license": "MIT"}, indent=2))
            self.write("plugins/%s/README.md" % name, name)
            self.write("plugins/%s/hooks/register.tsx" % name, "v1")
            rows += "| [%s](plugins/%s) v0.3.0 | x |\n" % (name, name)
        self.write("README.md", rows)
        self.commit("init")
        release.git("push", "--quiet", "origin", "HEAD:main")

    # The fake GitHub: like the real one, it refuses duplicate releases and assets.

    def fake_released_assets(self):
        return {tag: {name: state for name, (state, _) in self.assets.get(tag, {}).items()}
                for tag in self.releases}

    def fake_create_release(self, tag, title, notes):
        self.assertNotIn(tag, self.releases)
        self.releases[tag], self.titles[tag] = notes, title

    def fake_upload_asset(self, tag, path, replace):
        files = self.assets.setdefault(tag, {})
        self.assertEqual(replace, path.name in files)
        with zipfile.ZipFile(path) as archive:
            self.assertIsNone(archive.testzip())
            content = {name: archive.read(name).decode() for name in archive.namelist()
                       if not name.endswith("/")}
        files[path.name] = ("uploaded", content)
        self.uploads.append((tag, path.name))

    def attached(self):
        return {tag: sorted(files) for tag, files in self.assets.items()}

    def write(self, path, text):
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        Path(path).write_text(text)

    def commit(self, message):
        release.git("add", "-A")
        release.git("commit", "--quiet", "-m", message)
        return release.git("rev-parse", "HEAD").strip()

    def merge(self, branch, path, text, pr=True):
        """A squash merge of a pull request from `branch`."""
        self.write(path, text)
        sha = self.commit("merge " + branch)
        if pr:
            self.pulls[sha] = {"number": len(self.pulls) + 1, "title": "Change " + path, "branch": branch}
        release.git("push", "--quiet", "origin", "HEAD:main")
        return sha

    def release(self, **kwargs):
        with contextlib.redirect_stdout(io.StringIO()):
            release.release(**kwargs)

    def version(self, name):
        return release.read_json(release.manifest_path(name))["version"]

    def head(self):
        return release.git("rev-parse", "HEAD").strip()

    def tags(self):
        return release.git("tag").split()

    def remote_tags(self):
        return release.git("ls-remote", "--tags", "--refs", "origin")


class Releases(Repo):
    def test_first_release_is_1_0_0_for_every_plugin(self):
        self.release()
        self.assertEqual((self.version("one"), self.version("two")), ("1.0.0", "1.0.0"))
        self.assertIn("| [one](plugins/one) v1.0.0 |", Path("README.md").read_text())
        self.assertEqual(self.tags(), ["one--v1.0.0", "two--v1.0.0", "v1.0.0"])
        self.assertEqual(sorted(self.releases), ["one--v1.0.0", "two--v1.0.0", "v1.0.0"])
        self.assertEqual(self.titles["one--v1.0.0"], "one v1.0.0")
        self.assertEqual(self.titles["v1.0.0"], "v1.0.0")
        self.assertIn("First release of one", self.releases["one--v1.0.0"])
        self.assertEqual(release.git("cat-file", "-t", "one--v1.0.0").strip(), "tag")  # annotated
        self.assertIn("refs/tags/one--v1.0.0", self.remote_tags())
        self.assertIn("[skip ci]", release.git("log", "-1", "--format=%s"))

    def test_zip_example_in_the_readme_follows_only_its_plugin(self):
        self.release()
        other = "one-two--v9.9.9.zip two--v1.0.0.zip one--v1.0.0 one v1.0.0\n"
        self.write("README.md", Path("README.md").read_text() + "one--v1.0.0.zip\n" + other)
        self.commit("example")
        release.git("push", "--quiet", "origin", "HEAD:main")
        before = Path("README.md").read_text()
        self.merge("fix/a", "plugins/one/hooks/register.tsx", "a")
        self.release()
        expected = before.replace("plugins/one) v1.0.0", "plugins/one) v1.0.1")
        expected = expected.replace("\none--v1.0.0.zip", "\none--v1.0.1.zip")
        self.assertEqual(Path("README.md").read_text(), expected)

    def test_rerun_changes_nothing(self):
        self.release()
        head, releases, uploads = self.head(), dict(self.releases), list(self.uploads)
        self.release()
        self.assertEqual((self.head(), self.releases, self.uploads), (head, releases, uploads))

    def test_bump_per_branch_type(self):
        self.release()
        for branch, expected in (("fix/a", "1.0.1"), ("feature/a", "1.1.0"), ("refactor/a", "1.1.1"),
                                 ("chore/a", "1.1.2"), ("breaking/a", "2.0.0")):
            self.merge(branch, "plugins/one/hooks/register.tsx", branch)
            self.release()
            self.assertEqual(self.version("one"), expected, branch)
            self.assertEqual(self.version("two"), "1.0.0")
        self.assertIn("Change plugins/one/hooks/register.tsx (#5)", self.releases["one--v2.0.0"])

    def test_no_release_for_docs_tests_and_infrastructure(self):
        self.release()
        head = self.head()
        self.merge("docs/a", "plugins/one/README.md", "new")
        self.merge("test/a", "plugins/one/tests/a.test.tsx", "new")
        self.merge("chore/a", "scripts/x.py", "new")
        self.merge("feature/a", "README.md", Path("README.md").read_text() + "more\n")
        self.release()
        self.assertEqual(release.git("rev-list", "--count", head + "..HEAD").strip(), "4")
        self.assertEqual(len(self.tags()), 3)

    def test_merges_waiting_together_get_one_release_with_the_highest_bump(self):
        self.release()
        self.merge("fix/a", "plugins/one/hooks/register.tsx", "a")
        self.merge("feature/b", "plugins/one/hooks/register.tsx", "b")
        self.merge("fix/c", "plugins/two/hooks/register.tsx", "c")
        self.release()
        self.assertEqual((self.version("one"), self.version("two")), ("1.1.0", "1.0.1"))

    def test_missing_pull_request_releases_nothing(self):
        self.release()
        self.merge("fix/a", "plugins/one/hooks/register.tsx", "a", pr=False)
        self.merge("fix/b", "plugins/two/hooks/register.tsx", "b")
        head = self.head()
        with self.assertRaisesRegex(release.ReleaseError, "no merged pull request"):
            self.release()
        self.assertEqual((self.head(), len(self.tags())), (head, 3))

    def test_unknown_branch_type_releases_nothing(self):
        self.release()
        self.merge("claude/a", "plugins/one/hooks/register.tsx", "a")
        with self.assertRaisesRegex(release.ReleaseError, "no known branch type"):
            self.release()

    def test_retry_after_failed_github_release(self):
        with mock.patch.object(release, "create_release", side_effect=release.ReleaseError("down")):
            with self.assertRaises(release.ReleaseError):
                self.release()
        head = self.head()
        self.release()
        self.assertEqual(self.head(), head)
        self.assertEqual(sorted(self.releases), ["one--v1.0.0", "two--v1.0.0", "v1.0.0"])
        self.assertEqual(len(self.uploads), 4)

    def test_rejected_push_publishes_nothing_and_a_fresh_run_succeeds(self):
        start = self.head()
        self.merge("fix/a", "plugins/one/hooks/register.tsx", "newer")
        release.git("reset", "--quiet", "--hard", start)  # this run is behind main
        with self.assertRaises(release.ReleaseError):
            self.release()
        self.assertEqual((self.remote_tags(), self.releases), ("", {}))
        release.git("tag", "-d", *self.tags())  # a new runner starts from a fresh clone
        release.git("fetch", "--quiet", "origin")
        release.git("reset", "--quiet", "--hard", "origin/main")
        self.release()
        self.assertEqual(len(self.releases), 3)

    def test_dry_run_changes_nothing(self):
        head = self.head()
        self.release(dry_run=True)
        self.assertEqual((self.head(), self.tags(), self.releases), (head, [], {}))


class Scopes(Repo):
    """Plugin releases against global releases."""

    def setUp(self):
        super().setUp()
        self.release()

    def change(self, branch, name):
        self.merge(branch, "plugins/%s/hooks/register.tsx" % name, branch)

    def global_tags(self):
        return [tag for _, tag in release.marketplace_tags()]

    def register(self, name):
        market = release.read_json(release.MARKETPLACE)
        market["plugins"].append({"name": name, "source": "./plugins/%s" % name})
        self.write("plugins/%s/.claude-plugin/plugin.json" % name, json.dumps(
            {"name": name, "version": "1.0.0", "description": "d"}))
        self.write("README.md", Path("README.md").read_text() + "| [%s](plugins/%s) v1.0.0 |\n" % (name, name))
        self.merge("feature/add-" + name, release.MARKETPLACE, json.dumps(market))

    def test_single_plugin_release_is_not_global(self):
        self.change("fix/a", "one")
        self.release()
        self.assertEqual(self.global_tags(), ["v1.0.0"])
        self.assertEqual(self.titles["one--v1.0.1"], "one v1.0.1")
        self.assertEqual(self.attached()["one--v1.0.1"], ["one--v1.0.1.zip"])

    def test_partial_release_of_several_plugins_is_not_global(self):
        self.register("three")
        self.release()
        self.change("fix/a", "one")
        self.change("breaking/b", "two")
        self.release()
        self.assertEqual(self.global_tags(), ["v1.0.0"])
        self.assertEqual((self.version("one"), self.version("two"), self.version("three")),
                         ("1.0.1", "2.0.0", "1.0.0"))

    def test_global_release_when_every_plugin_is_released(self):
        self.change("fix/a", "one")
        self.release()
        self.change("fix/b", "one")
        self.change("feature/c", "two")
        self.release()
        self.assertEqual(self.global_tags(), ["v1.0.0", "v1.1.0"])
        self.assertEqual((self.version("one"), self.version("two")), ("1.0.2", "1.1.0"))
        self.assertEqual(self.titles["v1.1.0"], "v1.1.0")
        self.assertEqual(self.attached()["v1.1.0"], ["one--v1.0.2.zip", "two--v1.1.0.zip"])
        self.assertEqual(self.attached()["one--v1.0.2"], ["one--v1.0.2.zip"])
        self.assertIn("- two v1.1.0", self.releases["v1.1.0"])
        self.assertEqual(release.git("rev-parse", "v1.1.0^{commit}"),
                         release.git("rev-parse", "two--v1.1.0^{commit}"))
        self.assertIn("refs/tags/v1.1.0", self.remote_tags())
        self.assertIn(", v1.1.0 [skip ci]", release.git("log", "-1", "--format=%s"))

    def test_global_takes_the_highest_bump(self):
        self.change("breaking/a", "one")
        self.change("fix/b", "two")
        self.release()
        self.assertEqual(self.global_tags(), ["v1.0.0", "v2.0.0"])

    def test_first_global_release_is_added_to_existing_plugin_releases(self):
        release.git("tag", "-d", "v1.0.0")
        release.git("push", "--quiet", "origin", ":refs/tags/v1.0.0")
        del self.releases["v1.0.0"], self.assets["v1.0.0"]
        self.assets.clear()  # releases made before ZIPs existed
        head, uploads = self.head(), len(self.uploads)
        self.release()
        self.assertEqual(self.head(), head)
        self.assertEqual(self.global_tags(), ["v1.0.0"])
        self.assertEqual(len(self.uploads), uploads + 4)

    def test_zip_holds_the_tagged_plugin_without_development_files(self):
        for path in ("docs/use.md", "types/index.d.ts", ".mcp.json", "tests/a.test.tsx", "tsconfig.json",
                     ".env", "hooks/a.test.ts", "certs/x.pem", "node_modules/x/i.js", "credentials.json",
                     "__pycache__/x.pyc"):
            self.write("plugins/one/" + path, path)
        self.write("LICENSE", "MIT text")
        self.write("plugins/one/hooks/register.tsx", "released")
        self.merge("fix/a", "plugins/one/hooks/hooks.json", "{}")
        self.release()
        self.write("plugins/one/hooks/register.tsx", "not released")
        self.assets.clear()
        self.release()
        content = self.assets["one--v1.0.1"]["one--v1.0.1.zip"][1]
        self.assertEqual(sorted(content), [
            ".claude-plugin/plugin.json", ".mcp.json", "LICENSE", "README.md", "docs/use.md",
            "hooks/hooks.json", "hooks/register.tsx", "types/index.d.ts"])
        self.assertEqual(json.loads(content[".claude-plugin/plugin.json"])["version"], "1.0.1")
        self.assertEqual(content["hooks/register.tsx"], "released")

    def test_retry_recovers_missing_and_incomplete_assets(self):
        self.change("fix/a", "one")
        self.change("fix/b", "two")

        def fail_on_second_global(tag, path, replace):
            if tag == "v1.0.1" and path.name.startswith("two"):
                self.assets[tag][path.name] = ("starter", {})
                raise release.ReleaseError("down")
            self.fake_upload_asset(tag, path, replace)

        with mock.patch.object(release, "upload_asset", fail_on_second_global):
            with self.assertRaises(release.ReleaseError):
                self.release()
        head, tags, uploads = self.head(), self.tags(), len(self.uploads)
        self.release()
        self.assertEqual((self.head(), self.tags()), (head, tags))
        self.assertEqual(self.uploads[uploads:], [("v1.0.1", "two--v1.0.1.zip")])
        self.assertEqual(self.assets["v1.0.1"]["two--v1.0.1.zip"][0], "uploaded")

    def test_later_retry_keeps_the_plugins_of_that_global_release(self):
        self.register("three")
        self.release()
        del self.assets["v1.0.0"]
        self.release()
        self.assertEqual(self.attached()["v1.0.0"], ["one--v1.0.0.zip", "two--v1.0.0.zip"])

    def test_documentation_only_change_publishes_nothing(self):
        head, tags, uploads = self.head(), self.tags(), list(self.uploads)
        self.merge("docs/a", "plugins/one/README.md", "new")
        self.merge("docs/b", "plugins/two/docs/x.md", "new")
        self.release()
        self.assertEqual(release.git("rev-list", "--count", head + "..HEAD").strip(), "2")
        self.assertEqual((self.tags(), self.uploads), (tags, uploads))

    def test_reads_releases_from_gh(self):
        out = '{"tag_name":"v1.0.0","assets":[{"name":"a.zip","state":"uploaded"}]}\n'
        with mock.patch.dict(os.environ, {"GITHUB_REPOSITORY": "o/r"}), \
                mock.patch.object(release, "run", return_value=out):
            self.assertEqual(self.real_released_assets(), {"v1.0.0": {"a.zip": "uploaded"}})


class Checks(Repo):
    def check(self, branch="fix/a"):
        return "\n".join(release.check(branch, "origin/main"))

    def change(self, path, text):
        self.write(path, text)
        self.commit("change")

    def test_clean_branch_passes(self):
        self.change("plugins/one/hooks/register.tsx", "v2")
        self.assertEqual(self.check(), "")

    def test_branch_name(self):
        self.assertIn("is not allowed", self.check("claude/x"))

    def test_docs_branch_may_not_change_plugin_files(self):
        self.change("plugins/one/hooks/register.tsx", "v2")
        self.assertIn("releases nothing", self.check("docs/a"))
        self.assertIn("releases nothing", self.check("test/a"))

    def test_manual_version_change(self):
        path = release.manifest_path("one")
        self.change(path, Path(path).read_text().replace("0.3.0", "0.4.0"))
        self.assertIn("version changed from 0.3.0 to 0.4.0", self.check())
        self.assertIn("README.md: one is shown as v0.3.0", self.check())

    def test_new_plugin_starts_at_1_0_0(self):
        market = release.read_json(release.MARKETPLACE)
        market["plugins"].append({"name": "new", "source": "./plugins/new"})
        self.write(release.MARKETPLACE, json.dumps(market))
        manifest = {"name": "new", "version": "0.1.0", "description": "d",
                    "author": {"name": "a"}, "license": "MIT"}
        self.write("plugins/new/README.md", "new")
        self.write("README.md", Path("README.md").read_text() + "| [new](plugins/new) v0.1.0 | x |\n")
        self.change(release.manifest_path("new"), json.dumps(manifest))
        self.assertIn('a new plugin starts at "1.0.0"', self.check("feature/a"))

    def test_syntax_and_structure(self):
        self.write(".github/x.yml", "a: [\n")
        self.write("plugins/stray/README.md", "x")
        self.change("plugins/two/hooks/hooks.json", '{ "modules": ["./missing.tsx"] }')
        found = self.check()
        for expected in (".github/x.yml: invalid syntax", "plugins/stray is not listed",
                         "module ./missing.tsx does not exist"):
            self.assertIn(expected, found)


if __name__ == "__main__":
    unittest.main()
