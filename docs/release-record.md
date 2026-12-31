# Release record

| Item | Reference |
|---|---|
| Work items | [Issues 1 to 10](https://github.com/shehzadmehboob/umbra-241893/issues?q=is%3Aissue) |
| Original starter | commit `9a273f9` |
| Source revision | commit `b2a96dc` |
| Test run | [GitHub Actions run 52937607888](https://github.com/shehzadmehboob/umbra-241893/actions/runs/52937607888), passed |
| Image | `ghcr.io/shehzadmehboob/umbra-241893`, tag `b2a96dc4d204f30ab8ff172e4c3efb842021ce7a` |
| Digest | `sha256:66e8c8ba7ba02e5752fa91664623b38770353a3a2543ae16cb20b895bf18295e` |
| Deployment | Started in the pipeline with two replicas, PostgreSQL 17 and Redis. Campaign and load test passed |
| Rollback | `evidence/release-rollback.txt`, done with an earlier build on a local registry |

Staging and examination jobs are switched off, because they need a private server. This record was added after the release, through a pull request.

## Definition of done

- The behaviour matches the operating agreement, and each acceptance point has evidence.
- A test would fail if the rule broke. Expected numbers come from `tests/reference.cjs`.
- `npm run check`, build, and the unit, integration and browser suites pass on GitHub.
- The image scan has no fixable high or critical finding.
- Someone has read the change in a pull request before it reaches `main`.
- The release starts from an empty database and completes a campaign.

The earlier commits went straight to `main` during the exam, so they did not meet the pull request point. This change is the first that does.

## Problems found by running it

| Found by | Problem | Fix |
|---|---|---|
| Pipeline run 52935546883 | The image scanner version no longer existed | Pinned to a verified commit |
| Pipeline run 52935958356 | The load test needed Meridian to exist | It now makes its own history (`d2959f5`) |
| Pipeline run 52936595208 | The registry refused the image | Repository label and retry (`b2a96dc`) |
| Printing the publication | Menu shown and chart cut off | Print layout and a browser test |
| Phone test | The page was 8 px too wide | Grid spacing corrected |
