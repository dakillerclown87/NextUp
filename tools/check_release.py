"""Read-only release preflight: never rebuild or overwrite an existing version."""
import json
import os
import subprocess


def needs_build(pages, tag):
    if not isinstance(pages, list) or any(not isinstance(page, list) for page in pages):
        raise ValueError("Unexpected GitHub releases response.")
    matches = [release for page in pages for release in page if release["tag_name"] == tag]
    if not matches:
        return True
    if len(matches) != 1:
        raise ValueError("Multiple releases match this version; inspect Releases first.")
    version = tag.removeprefix("v")
    expected = {
        "manifest.json", "manifest.sig", "nextup-app.zip",
        "windows-manifest.json", "windows-manifest.sig", "nextup-windows-x64.zip",
        f"NextUp-Setup-{version}-x64.exe", f"NextUp-Setup-{version}-x64.exe.sha256",
    }
    uploaded = {a["name"] for a in matches[0]["assets"]
                if a.get("state") == "uploaded" and a.get("size", 0) > 0}
    missing = expected - uploaded
    if missing:
        raise ValueError("Existing release is incomplete; inspect it before retrying. Missing assets: "
                         + ", ".join(sorted(missing)))
    return False


def main():
    repo = os.environ["GITHUB_REPOSITORY"]
    tag = os.environ["NEXTUP_RELEASE_TAG"]
    # Listing includes drafts and avoids treating authentication/network errors as 404.
    result = subprocess.run(
        ["gh", "api", "--paginate", "--slurp", f"repos/{repo}/releases?per_page=100"],
        capture_output=True, text=True, check=True,
    )
    build = needs_build(json.loads(result.stdout), tag)
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
        output.write(f"build={str(build).lower()}\n")
    if build:
        print(f"No existing release for {tag}; build may proceed.")
    else:
        print(f"{tag} already has all release assets; skipping without changing them. "
              "Publish its draft if needed, or bump the version for a new update.")


if __name__ == "__main__":
    main()
