# Publishing your first release and future bug fixes

## Setup for dakillerclown87/NextUp

Publisher setup is complete for this repository. Preserve the existing public key
and the matching **NEXTUP_SIGNING_KEY** Actions secret; do not generate a new key.
The first configured installer is **v2.0.0-beta.64**.

For each future update:

1. Commit the reviewed changes, bump the application/installer version and update the changelog.
2. Open **Actions → Publish signed release → Run workflow** on `main`.
3. Review the resulting draft under **Releases**, then publish it. The workflow
   does not run on tag pushes, so publishing the draft cannot trigger a second build.
4. Users can check for the published update in NextUp. Older installations with
   a blank publisher key need the beta.64 installer or newer once, installed over
   their existing copy to retain settings.

Runs are serialized. Before building, the workflow checks all release pages,
including drafts. A version with all eight uploaded, nonempty assets is skipped
without changing it. An incomplete release or API failure stops the run for
inspection. Use a new version for new code; existing assets are never overwritten.

Historical failed runs retain their annotations. Re-running an old run uses its
old workflow, so use **Run workflow** on `main` for these changes.

## One-time publisher setup

If NextUp says updates are not published/configured, the downloaded build has
no trusted GitHub repository and/or public signing key. This is publisher setup,
not a problem with your Spotify or Twitch account. Uploading just an EXE to a
release does not enable the signed updater. Until setup is complete, install a
newer official NextUp EXE over the existing installation; do not uninstall or
delete the user-data folder first.

1. Create your own empty GitHub repository. Upload this **source folder**, not
   `%LOCALAPPDATA%\NextUp`. Keep the included `.gitignore` and LICENSE.
2. In a development environment with requirements installed, run:

   `python tools/release.py --generate-key --repository YOURNAME/YOURREPO`

   This updates `publisher.json` with your public key/repo. The private key is
   saved outside the repository at `~/.nextup-signing/private-key.txt`.
3. Back up that private key securely. In GitHub → repository Settings → Secrets
   and variables → Actions, add **NEXTUP_SIGNING_KEY**, containing that file's
   base64 text. Never commit it, post it in chat, or put it in an application ZIP.
4. Commit `publisher.json` with only the public key. Preserve the public/private
   key pair across future releases. Installed clients pin this trust anchor.
   Its repository must be `YOURNAME/YOURREPO`, not a full URL. The repository
   needs to be public for this unauthenticated updater. The release workflow
   now validates the repository, key pair and version tag before building.
5. Review provider policies and licensing before distributing. Authorizing a
   Spotify app for your own account does not authorize unlimited public users.
6. Run the NextUp test suite and test the real Windows services using your accounts.
7. Set `studio/__init__.py` to the new version and increment the installer numeric version. Commit
   and push. Run **Actions → Publish signed release → Run workflow** on `main`.
8. The release workflow tests and builds the Windows EXE, then smoke-tests the
   bundled imports and silent installation. It signs the source update and
   Windows runtime update assets and creates a draft GitHub Release for review and publication. GitHub Actions
   must be enabled and the signing secret present.
9. New users download `NextUp-Setup-<version>-x64.exe` and install it. No Python
   is required. Their copy now trusts your repository/public key for later updates.
   GitHub also provides the source; the EXE does not change the project's MIT license.

Installations with no publisher configured must receive your first configured
build once. After that, the in-app
flow handles releases without another manual installer download.

To check publishing configuration locally without creating release files, open
PowerShell in the source folder with the development requirements installed:

```powershell
$env:NEXTUP_SIGNING_KEY = (Get-Content "$HOME/.nextup-signing/private-key.txt" -Raw).Trim()
python tools/release.py --check-publisher
Remove-Item Env:NEXTUP_SIGNING_KEY
```

Only the project owner performs this setup. Regular users never need a signing
key or a GitHub developer account. Do not send anyone your private key.

## What an installation or update keeps

Starting with the beta.64 installer, a successful component check and activation
automatically removes older version folders. It keeps the active version and
one previous version for the Start menu rollback shortcut. A staged pending
update is also protected until activation. Cleanup failures (for example a
locked old file) do not fail installation; the launcher retries at its next start.
Failed component checks leave the current version and existing version folders
alone. Invalid installation markers stop cleanup instead of guessing.

Settings, linked-account tokens, queued songs, widgets/backgrounds and overlay
keys remain in `%LOCALAPPDATA%\NextUp\userdata`. Cleanup only targets recognized
version folders under `%LOCALAPPDATA%\NextUp\versions`; it does not delete your
Downloads folder, installer EXEs or unrelated files. It does not reset settings
or copy the publisher's personal settings into users' installations.

This change lives in the stable bootstrap: existing users need this installer
once to receive cleanup support. Later signed app updates use that bootstrap
without reinstalling. Install into the same per-user location to keep settings.

## Shipping a fix

Edit the source, add a meaningful regression test, update CHANGELOG.md, bump the application and installer
versions, commit/push, run **Publish signed release** on `main`, then review
and publish its draft. Users on the beta channel can check for it in Updates. Releases must have
the matching assets and valid signature: source clients use `nextup-app.zip`,
`manifest.json`, `manifest.sig`; EXE clients use `nextup-windows-x64.zip`,
`windows-manifest.json`, `windows-manifest.sig`. Publishing an ordinary commit
alone is not an application update.

`publisher.json` accepts `channel: "beta"` (includes prereleases) or `"stable"`
(excludes prereleases). Users do not automatically install unreviewed commits.
The channel/trust anchor is retained when staging a release.

The updater downloads only from GitHub release hosts, limits download/extracted
sizes, verifies Ed25519 and SHA-256, rejects unsafe ZIP paths and stages a new
version. It never edits user data. EXE updates include a complete private runtime and dependencies for each version;
no Python/pip installation runs on the user's machine. Source clients continue
using per-version virtual environments. The stable bootstrap itself is intentionally not overwritten
by these application updates; changing the minimum Python/bootstrap contract
requires a separately explained bootstrap upgrade.

For a manual local release build, run `python tools/build_windows.py` first, then load your private key into the environment
variable NEXTUP_SIGNING_KEY and run `python tools/release.py`. Do not paste
private keys into shell commands that will be saved in shell history.

No Windows Authenticode signing is configured. The EXE is unsigned; users may
see an unknown-publisher prompt. Ed25519 release verification is separate.
See WINDOWS-BUILD.md for the complete build process and runtime layout.

