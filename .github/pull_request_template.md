## What?

<!-- Link the Jira task (e.g., DTT-123) or close the GitHub issue (e.g., Closes #123) -->

## Checklist:

**Required to set up the environment to test this PR**

- [ ] It has new migrations.
- [ ] It has one or more commands that you need to run, like seeders or custom commands.
- [ ] It has new dependencies, or dependencies, that need to be updated.
- [ ] It has new environment variables

**Have you done all items below?**

- [ ] I have made responsivity tests in different screen sizes _(only if the project must be responsive)_
- [ ] I have made corresponding changes to the .env.example file
- [ ] I have made corresponding changes to the documentation
- [ ] I ensured that all new relation id columns is a foreign key and have cascade delete/update if needed
- [ ] My code follows the style guidelines of this project
- [ ] I have performed a self-review of my own code
- [ ] I have added tests that prove my fix is effective or that my feature works
- [ ] New and existing tests pass locally with my changes
- [ ] I have merged the source branch into my current branch

**Smoke test**

- [ ] I ran the feature and it works as expected
- [ ] I tested the main flow
- [ ] My changes generate no new warnings or errors (browser console / server logs)

## How can it be tested?

<!-- Short steps so the reviewer/QA can reproduce what you tested -->

1. Go to...
2. Click/do...
3. Expected result:

## Evidence

<!-- Required. Screenshot or video (Loom, GIF, etc.) of what you tested above -->

## Side effects

- [ ] This PR only changes what the task requires
- [ ] This PR also changes other parts of the system:

<!-- If checked, list what was changed and why -->
