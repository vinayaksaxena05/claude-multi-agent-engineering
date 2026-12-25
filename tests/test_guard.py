"""Checks the destructive-command guard. Commands are only passed to it as text, never run."""
import io
import json
import runpy
import time
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

HOOK = Path(__file__).resolve().parents[1] / ".claude/hooks/guard_destructive_commands.py"
main = runpy.run_path(str(HOOK))["main"]

ASK = r"""
git reset --hard HEAD~1
git clean -fd
git push --force origin main
git push -f
rm -rf build
cd x && rm -r -f build
rm -fr build
rm -Rf build
rm -f -r build
rm build -fr
rm --recursive --force build
rm --force --recursive build
rm -r --force build
/bin/rm -fr build
Remove-Item -Recurse -Force .\build
Remove-Item .\build -Recurse
Remove-Item .\build -r -fo
ri .\build -r -fo
rm .\build -Recurse -Force
rm .\build -r -fo
del .\build -Recurse
rmdir .\build -Recurse -Force
cmd /c rmdir /s /q build
cmd /c del /s /q build
rm -r build
rm build -R
rm --recursive build
git rm -rf src
cmd /c rd /s /q build
cmd /c "rd /s/q build"
cmd //c rd //s //q build
cmd /c del /q /s build
cmd /c del /q/s build
cmd /c "del build /s"
find build -delete
find . -name '*.log' -type f -delete
find . -name '*.log' -exec rm {} \;
find . -name '*.log' -print0 | xargs -0 rm
python -c "import shutil; shutil.rmtree('build')"
node -e "fs.rmSync('build', {recursive: true})"
node -e "fs.promises.rm('build', { recursive: true, force: true })"
[System.IO.Directory]::Delete('build', $true)
psql -c 'DROP TABLE users'
terraform destroy
kubectl delete pod x
aws s3 rm s3://b --recursive
docker system prune -a
npm publish
""".strip().splitlines()

QUIET = r"""
ls -la
git status
git push origin main
git push --force-with-lease
git rm --cached notes.txt
rm notes.txt
rm -f notes.txt
rm -f a.txt && grep -r word src
rm -f a.txt; ls -R
rm my-report-file.txt
docker run --rm -it node:24 node -e 1
docker run --rm img grep -rf words.txt src
npm run format -- -r
node --test dashboard
Get-ChildItem -Recurse -Force
Get-ChildItem -Recurse | Select-String word
Remove-Item notes.txt
Remove-Item notes.txt; Get-ChildItem -r
rmdir empty-folder
rmdir /tmp/s-old /docs
cmd /c del /q notes.txt
cmd /c dir /s
git rm -r --cached build
git remote rm origin
rm -f notes.txt && node -r ./setup.js app.js
rm -v notes.txt
find . -name '*.log' -type f
find . -name '*.py' -exec grep -n word {} +
ls | xargs grep word
grep -rn rmtree src
node -e "fs.mkdirSync('build', {recursive: true})"
docker rm old-container
""".strip().splitlines()


def decide(raw: str) -> str:
    out = io.StringIO()
    with patch("sys.stdin", io.StringIO(raw)), redirect_stdout(out):
        assert main() == 0
    text = out.getvalue()
    return json.loads(text)["hookSpecificOutput"]["permissionDecision"] if text else "quiet"


class GuardTest(unittest.TestCase):
    def test_commands(self) -> None:
        for expected, commands in (("ask", ASK), ("quiet", QUIET)):
            for command in commands:
                with self.subTest(command=command):
                    self.assertEqual(decide(json.dumps({"tool_input": {"command": command}})), expected)

    def test_long_commands_are_asked_about_without_checking(self) -> None:
        # Claude Code runs the command anyway once the hook's 10 seconds are up.
        for command, expected in (("echo " + "a" * 60_000, "ask"), ("echo " + "a" * 9_000, "quiet")):
            self.assertEqual(decide(json.dumps({"tool_input": {"command": command}})), expected)

    def test_hard_to_check_commands_stay_well_within_the_time_limit(self) -> None:
        # The first one took over 12 seconds at 6,000 characters.
        for start, rest in (("rm -", "r"), ("rm -r ", "rm -r "), ("rd ", " "), ("rm ", " -"), ("rm(", "rm("), ("ri ", " -")):
            with self.subTest(start=start):
                command = (start * (4_000 // len(start)) + rest * 6_000)[:9_990] + "\nrm -r x"
                began = time.perf_counter()
                self.assertEqual(decide(json.dumps({"tool_input": {"command": command}})), "ask")
                self.assertLess(time.perf_counter() - began, 5)

    def test_bad_input_is_ignored(self) -> None:
        self.assertEqual(decide("not json"), "quiet")


if __name__ == "__main__":
    unittest.main()
