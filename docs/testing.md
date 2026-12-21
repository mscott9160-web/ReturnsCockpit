# Testing

| Command                     | Covers                                                                                   |
| --------------------------- | ---------------------------------------------------------------------------------------- |
| `npm test`                  | Calculations, validation, imports, price handling, and data-saving failures              |
| `npm run test:e2e`          | The demo in a browser, at desktop and phone size, including contrast, text size, and keys |
| `npm run test:e2e:supabase` | Sign-in, saving, large ledgers, account deletion, and access between users. Needs Docker |
| `npm run test:volume`       | Many users at once. Needs Docker. Not part of CI                                         |

CI runs the first three on every pull request and on `master`. It also runs the demo and signed-in tests in Firefox and WebKit, the engine in Safari. Set `CI=1` to do the same locally, after `npx playwright install`.

## Not covered

- Signed-in use on real phones. Tests imitate phone screens
- The hosted Supabase project under load, or for long periods
- Restoring a backup
- Real confirmation and reset emails. Tests use a local inbox
- Screen readers. Tests check labels, focus, and contrast, but nobody has used the app with one
- An independent security review
- Crash reports reaching a real Sentry project. A local check confirmed what one contains

Add to this list when a gap is found, and remove a line when a test covers it.
