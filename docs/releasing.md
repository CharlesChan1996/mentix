# Releasing

Maintainer notes. A release publishes the packages that changed, tags the repository, and attaches the plugin file to a GitHub release.

Today the release is `@mentix/dsh`, the plugin in `plugins/dsh`. It has no build step and no dependencies, so `npm pack` and `npm publish` run in that folder.

## Checklist

1. Make sure `main` is green in CI.
2. Set the version in the root `package.json` and in every package you release. Keep them in step while the project is `0.x`.
3. Move the entries under "Unreleased" in `CHANGELOG.md` into a section with the version and the date. Do the same in `plugins/dsh/CHANGELOG.md`. Update the links at the bottom of `CHANGELOG.md`.
4. Run the full check:

   ```bash
   pnpm install --frozen-lockfile
   pnpm build
   pnpm test
   pnpm lint
   pnpm format:check
   ```

5. Pack the plugin into a folder outside the repository, and look at what is inside:

   ```bash
   cd plugins/dsh
   npm pack --pack-destination ../../../mentix-pack
   tar -tzf ../../../mentix-pack/mentix-dsh-X.Y.Z.tgz
   ```

   The list holds the source files, `README.md`, `README.zh-CN.md`, `CHANGELOG.md`, `LICENSE` and `docs/`. It holds no `test/` folder.

6. Commit, tag and push:

   ```bash
   git add -A
   git commit -m "chore: release vX.Y.Z"
   git tag vX.Y.Z
   git push origin main --tags
   ```

7. Create the GitHub release and attach the file you packed in step 5:

   ```bash
   gh release create vX.Y.Z ../mentix-pack/mentix-dsh-X.Y.Z.tgz --title "Mentix X.Y.Z" --notes-file RELEASE_NOTES.md
   ```

   Use only this version's section of the changelog as the notes.

8. Publish the same file to npm. With two-factor authentication on, npm asks you to approve the publish in a browser.

   ```bash
   npm publish ../mentix-pack/mentix-dsh-X.Y.Z.tgz --access public
   ```

9. Check the result:

   ```bash
   npm view @mentix/dsh version
   ```

   Then install it into an empty profile and read the composed configuration. Use a throwaway `DSH_HOME` so your own profiles stay untouched:

   ```bash
   DSH_HOME=$(mktemp -d) npx @deepseek-ai/dsh plugin --profile check add @mentix/dsh
   DSH_HOME=<the same folder> npx @deepseek-ai/dsh --profile check --dump-config
   ```

   The output has a layer for `@mentix/dsh`. Repeat with the release address to check the download.

10. Check the repository settings: the description, and the topics `dsh-plugin`, `deepseek-harness` and `ai-agent`. The topic `dsh-plugin` is how community lists find DSH plugins.
