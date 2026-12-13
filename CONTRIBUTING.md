# Contributing

Feedback, bug reports, and proposals are welcome through GitHub issues. Open an issue before preparing a substantial change so the direction and ownership terms are clear.

Substantive external contributions will not be merged until the contributor and Alexander Rozhnov execute a separate contributor agreement. That agreement must preserve the maintainer's ability to reproduce, modify, sublicense, relicense, and commercially license the contribution while the contributor retains any copyright they hold.

Until that agreement process is published, use issues for suggestions rather than submitting implementation or documentation PRs. Issue discussions are not confidential and do not transfer ownership of either party's pre-existing material.

Contributors must have the right to submit all material they provide and must disclose material third-party or AI-generated content whose terms or authorship may affect reuse.

## Framework Evolution Gate

Classify each change as **constitution** (purpose, invariant or allowed tradeoff), **instrument** (means), **application rule** (trigger, owner, scope, exit), or **implementation/adoption** (an existing rule fails or is unused). Use [CONSTITUTION](docs/CONSTITUTION.md) and [TOOLKIT](docs/TOOLKIT.md), not a new approval workflow. State the level in the ordinary change discussion. A constitutional change needs explicit human agreement on what is retained, amended or superseded; an authorized ordinary repair does not. Never promote a local workaround into a universal principle. Align the human references, core, affected workflow and existing adoption requirement, identifying replaced duplication and proof limits. These references are not mandatory reading on every execution step.

Apply this gate when shaping every framework update and again before release, including fixes and wording changes. Before adding a universal rule, skill, workflow, artifact, or public term, confirm all of the following:

- it addresses a repeated collaboration failure, not one project's local preference;
- its user benefit can be stated as a concrete before/after, with evidence proportionate to the change; distinguish a hypothesis, simulation, automated test, and observed real use;
- it maps into the existing compass-to-next-action cycle and has a clear trigger and exit;
- it reuses existing roles, artifacts, routes, and plain language unless they cannot express the case;
- it remains useful across agent environments or states the smallest capability fallback;
- it stays invisible to the human until relevant and replaces or removes any wording it makes redundant.

Compare the proposal with existing mechanisms and prior releases. If the behavior is already covered, first distinguish a missing implementation or adoption from a missing rule; do not rewrite the same intent as a new feature. Before shipping, trace purpose -> owner -> action -> evidence against one new case and one previously working case. Generalize the existing rule instead of adding exceptions; preserve roles, continuation, Guard and human control.

Weigh the benefit against added concepts, context, model calls, coordination steps, user decisions, and upkeep. Test the existing rule on the new case and a retained counterexample. Prefer deleting a redundant condition or merging equivalent rules. Justify a separate mechanism by the guarantee lost under reuse. Added complexity is justified only by a clear benefit; simplification must not discard necessary safety or meaning. Initial agreement is not evidence: challenge weak assumptions and recommend simplifying, deferring, or not releasing when warranted.

Give one short review in the existing PR or change discussion: **Benefit / Evidence and limits / Complexity tradeoff / Verdict** (`ship`, `simplify`, `defer`, or `no release`). Explain the user outcome in ordinary language, not internal procedure names. Scale the review to the change and reuse current evidence; do not create a separate audit artifact, agent, scheduler, or runtime ritual. A passing structural test or a new version number is not proof of user value.

A lesson that fails this gate belongs in project instructions, an issue for further evidence, or an existing mechanism's example rather than the universal runtime.

Every behavior-changing update must carry its adoption work in an existing `adoptionRequirements` entry, not only release notes: what existing project artifacts/participants to review, the safe checkpoint and owner, how to repair or propose refactoring for actual gaps, and what observed result closes the transition. Reuse current evidence or record source-backed NO_CHANGE when no repair is needed. Refactoring is conditional on findings and scope authority, never mandatory churn. Include shared publication and affected participants' retrieval/application readback for changed shared meaning, maps, contracts or rules. Test a missing/stale-proof case as well as successful continuation; keep any live-adoption gap explicit. A release without this route is not ready, even if its files and unit tests are correct.

## Publication Completion

Choose X.Y.Z by the public change, not the number of commits: Z restores or clarifies existing behavior; Y adds a compatible capability; X requires an incompatible transition. Graph format and product revisions have independent identities. Merge is not release: main/update availability may precede the public GitHub Release. Report that interval as unpublished or publication incomplete, not a failed installation. Once publishing is authorized, finish the missing authorized steps; never move a conflicting released tag or create another version to hide a mismatch.

At close, reread live remote source/version, exact tag commit, Release version/title/draft/prerelease/Latest status, source archive and updater selection. Require agreement with the accepted source; a dispatch-time metadata snapshot cannot establish current publication status. Reuse unchanged validation evidence and perform only missing boundary checks. Keep installed-kit, project activation and public publication status distinct; do not roll back or reinstall to fix a display mismatch. No new release automation or artifact system is needed.
