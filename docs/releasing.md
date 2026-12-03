# Releasing

Maintainer notes for publishing a new version. `@mentix/common`, `@mentix/mcp-server`, and `@mentix/cli` are published to npm. `@mentix/relay-server` is private and distributed as source.

## Checklist

1. Make sure `main` is green in CI.
2. Update the `version` field in every `packages/*/package.json` and in the root `package.json`. Keep them in lockstep while the project is `0.x`.
3. Move the entries under "Unreleased" in `CHANGELOG.md` into a new version section with today's date, and update the comparison links at the bottom.
4. Run the full check locally:

   ```bash
   pnpm install --frozen-lockfile
   pnpm build
   pnpm test
   pnpm lint
   pnpm format:check
   ```

5. Preview what will be published:

   ```bash
   pnpm -r --filter "./packages/*" exec npm pack --dry-run
   ```

   Check that each tarball contains `dist/`, `README.md`, `LICENSE`, and no test files.

6. Commit, tag, and push:

   ```bash
   git commit -am "chore: release v0.x.y"
   git tag v0.x.y
   git push origin main --tags
   ```

7. Publish. `pnpm publish` replaces `workspace:*` with the real version numbers.

   ```bash
   npm login
   pnpm -r publish --access public
   ```

8. Create a GitHub release from the tag and paste the changelog section into it.
