# Vydykhai: Team Autopilot for People and AI

Архитектура: [Конституция — цели и принципы](docs/CONSTITUTION.md) → [Инструментарий — зачем и когда применять](docs/TOOLKIT.md) → действующие процедуры. Это объяснение системы, не дополнительные обязательные шаги каждой задачи.

«Выдыхай» - командный автопилот для людей, которые работают над одним проектом, каждый со своим AI. Он связывает разные компьютеры, модели и агентные среды в один общий курс: цель, память, задачи и приемку. Работа, сделанная отдельно, сходится в один результат, а участники не ломают изменения друг друга.

Vydykhai полезен и одному человеку, который ведет проект через несколько AI-сессий, и особенно команде, где у каждого свои инструменты. После подключения каждый участник общается со своим оркестратором обычным языком; оркестраторы сами поддерживают общий маршрут, организуют сфокусированную работу, собирают результаты и возвращают проект к ближайшему проверяемому результату (DOD), если работа остановилась или разошлась.

Vydykhai is a team autopilot for people working on one project, each with their own AI. It connects different computers, models, and agent environments through one shared course: goal, memory, tasks, and acceptance. Work done separately converges into one result without participants breaking one another's changes.

Vydykhai helps a solo builder working across several AI sessions and becomes especially valuable when each team member uses different tools. After setup, every participant speaks naturally to their own orchestrator; the orchestrators maintain the shared route, organize focused work, collect results, and return the project to its nearest verifiable outcome (DOD) when work stalls or diverges.

Created and originally published by [Alexander Rozhnov / Александр Рожнов](https://github.com/vonjor-lab).

Current version: `2.3.9` (Continuity, local candidate pending independent acceptance)

**[Амбиция Vydykhai](docs/CONSTITUTION.md#амбиция-vydykhai) · [A8 Integration](docs/design/a8-integration.md) · локальный кандидат, не стабильный выпуск.** Основа: `8871516f7606e888c95ef4b549e0726ad2b0eef0`. Сначала проверьте обновление и откат на копии. Пилот требует отдельного решения. [Пример поручения](docs/workflows/context-preparation.md#one-ordinary-path).

Experimental candidate for isolated evaluation only. Pin the commit. The version denotes base compatibility. To exercise the installed CLI from a clean source checkout use Node 22 and `node --test --test-name-pattern="installed work|ordinary impact" tests/context-prepare.test.mjs tests/memory-route.test.mjs`. For the released kit use the release/2.x channel.

**Для установки скажите в чате:** «Установи или обнови фреймворк из этого архива в моём проекте. Включи локальную проверку при открытии и продолжении. Фоновый запуск оставь выключенным, если я раньше явно его не разрешил». Базовая проверка читает состояние проекта и его журнал Return, сохраняет отметки в проекте и сообщает только об изменениях. Для остановки скажите «Поставь Guard на паузу». Если среда запрашивает доверие к локальному hook, она показывает свой запрос. Без доступного hook проверка срабатывает на поддержанном входе продолжения фреймворка. Самостоятельное обнаружение при закрытом чате требует отдельного разрешения и проверенного системного адаптера.

Цель проекта задает человек. Цель оркестратора - доводить ее до проверенных, сохраненных результатов с разумным общим расходом, не выполняя работу вместо исполнителей. Проект растет через готовые модули и их публичные контракты, а не через бесконечное расширение контекста. Перед содержательным исправлением разбирается причина неуспеха; одна измененная попытка предшествует обоснованной эскалации. Независимый контроль проверяет результат и направление, Health Review сохраняет обязательства по здоровью проекта и организации работы. Завершенная задача не запускается снова, но здоровье активного проекта не отменяется.

The human owns the project goal. The orchestrator organizes verified, retained outcomes at a reasonable whole-chain cost; focused executors do the work. Scale through accepted modules and public contracts, not ever-growing context. Diagnose before substantive repair, allow one changed attempt, then escalate by cause. Independent review checks results and direction; Health Review retains project and orchestration health obligations after task completion. Existing evidence and failures survive changes.

These are operating contracts, not universal guarantees. Isolated evidence does not prove unattended operation, production resource telemetry, every host's enforcement, timeout elimination or measured savings. Actual participant adoption and supported observation/delivery must be demonstrated; unavailable coverage stays explicit. Experimental strict control infrastructure is not a prerequisite for ordinary delivery, and adopted safety is never silently bypassed.

License: [PolyForm Small Business 1.0.0](LICENSE.md); [separate commercial licensing](COMMERCIAL-LICENSING.md) is available.

## Что Vydykhai берет на себя

Если AI-среда перестала надёжно показывать ход работы, контроль может опираться на согласованные результаты и сроки. Пропущенная контрольная точка возвращает вопрос оркестратору, но не запускает задачу заново. Эту возможность подключают к реальным задачам и явно показывают ограничения среды.

- **Сам проверяет готовность карты проекта.** При подключении и подходящем обновлении находит недостающие карты кода, модулей и контракты, назначает одну задачу на проверку существующей архитектуры и показывает ограничения. Изменение границ предлагает человеку до правок; независимая работа продолжается.
- **Организует путь к результату.** Превращает сырую цель в общий бриф, ближайший DOD, ограниченные задачи и одно понятное следующее действие.
- **Готовит сложные изменения без лишних церемоний.** Простую задачу можно сразу выполнять; перед возвращением к запутанной теме AI восстанавливает прежние решения. Когда несколько задач должны сложиться в одно изменение, при доступном контроле назначается временный ведущий по его согласованности. Пользователю объясняют зачем и какой результат он увидит следующим.
- **Сводит людей и разные AI в одну работу.** Участники могут действовать асинхронно на своих компьютерах и в своих агентных средах; общий репозиторий связывает их планы, результаты и приемку.
- **Включает людей как агентов смысла.** Оркестратор обращается к конкретному человеку только за его решением или проверкой, объясняет, что требуется и куда вернется результат; независимая работа тем временем продолжается.
- **Сохраняет смысл по мере роста проекта.** Перед изменением AI проходит от цели к затронутым модулям, их входам, результатам и зависимым частям, читает актуальную документацию и только затем код. Изменение поведения и документации идет одной работой. Прежние решения, идеи, уроки и обещания вернуться находятся по связанным сущностям; если карта неполна или противоречива, система сначала проводит ограниченное исследование, а не угадывает и не строит функцию заново.
- **Восстанавливает движение.** Если работа остановилась, результат не вернулся или оркестратор потерял фокус, Vydykhai сверяется с общим состоянием и возвращает работу к следующему шагу. Зависший служебный процесс или старый формат результата не должны превращать восстановление в день повторных запусков. Служебный ремонт не заменяет цель: после него продолжается работа либо возвращается ожидающий вопрос. Если агентная среда не позволяет независимую проверку, это ограничение показывается явно.

## What Vydykhai Owns

- **Organizes the route to an outcome.** It turns a rough goal into a shared brief, the nearest DOD, bounded tasks, and one clear next action.
- **Prepares complex changes proportionately.** Clear tasks go straight to execution; uncertain areas first recover prior decisions. When several tasks must form one coherent change, a temporary lead can follow the solution if the environment supports the required supervision. The person hears why and what result to expect next.
- **Converges people and different AI tools.** Participants may work asynchronously across their own computers and agent environments while one shared repository connects plans, results, and acceptance.
- **Includes people as agents of judgment.** The orchestrator asks a specific person only for the decision or review they own, explains what is needed and where the result returns, and keeps independent work moving.
- **Preserves understanding as the project grows.** Before a change, AI follows the goal through touched modules, their inputs, outputs and dependent parts, reads current module documentation, and inspects owned code only when changing it. Ready modules connect through documented public interfaces and fixed releases, without rereading or patching their internals. Behavior and documentation change in the same piece of work. Prior decisions, ideas, lessons and promises to return are found through related entities; if the map is missing or contradictory, the system runs bounded discovery instead of guessing or rebuilding the capability from scratch.
- **Restores forward motion.** If work stalls, a result does not return, or the orchestrator loses focus, Vydykhai reconciles shared state and returns to the next step. A stale service process or older result format should not turn recovery into a day of repeated starts. Service repair does not replace the goal: afterward, resume work or restore the question awaiting the person. When an agent environment cannot support an independent check, the limitation stays explicit.

## Give This To Your Agent

Open your coding agent in the project you want to build and send either version as one message:

```text
Подключи Vydykhai к этому проекту и запусти оркестратор. Сам определи возможности своей агентской среды и выполни BOOTSTRAP.md; спрашивай меня только о недостающем доступе или решении: https://github.com/vonjor-lab/vydykhai-humans-as-agents/tree/release/2.x
```

```text
Connect Vydykhai to this project and start the orchestrator. Determine the capabilities of your agent environment, follow BOOTSTRAP.md end to end, and ask me only for missing access or a decision: https://github.com/vonjor-lab/vydykhai-humans-as-agents/tree/release/2.x
```

That is the normal installation path. The agent identifies the target repo, installs and validates the framework, connects the shared operating space, prepares Project State, and starts the dedicated orchestrator. A bare URL is not enough to express intent; either sentence above is.

If the project is still only an idea and has no repository, send the same request. The agent asks only for unresolved host, owner, or visibility and prepares a private Git-backed operating repo when its tools allow.

The human may still need to grant repository/network access or approve merge. They should not need to clone repositories, run installer commands, choose skills, or copy prompts.

## How It Works

When live task observation is unavailable, an agreed checkpoint can keep unfinished work visible: a missing expected receipt prompts one manager review, not an automatic restart. Coverage must be proven on enrolled working tasks; an installation test alone does not protect the project.

- Start with a rough goal. Your orchestrator helps shape it into a shared compass, brief, nearest DOD, and visible plan.
- Each participant keeps one personal project orchestrator. The orchestrators coordinate what, why, when, and who through shared Git-backed state; focused task, discovery, lab, and maintenance contexts own the actual work.
- Every focused context receives only the applicable goal, boundary, entity route, module documentation, memory, verification, human checkpoint, and return route. It distinguishes consuming a released module from developing it: public contract and release for use, maintainer design and owned code for authorized change; exact multi-part obligations use a checked envelope so none can disappear during summarization. The task continues autonomously inside that contract and consults the orchestrator only at a real boundary.
- Reasoning follows the work: flagship/Low for routine orchestration, temporary High for recovery, flagship/High for unresolved solution work, and a proven efficient model for ready execution.
- Accepted corrections and lessons update shared project memory and the affected plan. A participant's durable learning can therefore guide the other orchestrators instead of remaining inside one chat.
- Results are written to durable shared state before the orchestrator is notified. After productive handoff or a real wait, the orchestrator remains available instead of polling; a service interruption does not discard its next working step. Newer results and unrelated memory updates do not hide pending work; lost cross-context messages do not make a person recover or resend it.
- Where an independent trigger is available, Project Guard checks meaningful events and a schedule without using a model while healthy. Routine checks read changes rather than the entire history. Unchanged checks stay silent; a stale local lock is removed only after safe reconciliation, and an unresponsive service task is transferred once instead of being woken repeatedly. A real mismatch starts a bounded repair or confirmed rotation without stopping unrelated safe work, and any question already awaiting the person returns to the foreground afterward.

People normally speak only to their orchestrator in natural language. Vydykhai uses native context creation, messaging, and UI controls when the harness supports them; otherwise it uses the shared tracker and gives one exact human action. It never treats a missing harness capability as completed automation.

## Когда проект запущен / When The Project Is Ready

Установка файлов еще не означает, что проект запущен. `doctor` проверяет целостность комплекта, а `$project-launch` доказывает, что общий рабочий контур действительно готов. Результатом становится видимый статус запуска и одно следующее действие.

The project is ready only after its activation receipt proves:

- the target repository and current framework kit;
- one shared writable Git-backed repository and durable tracker;
- each current participant's role, personal orchestrator, required access, and input route;
- only the environments, safe protected references, authority, and recovery path needed by the first DOD;
- the accepted goal, current DOD, visible plan, active orchestrator, result-return route, available recovery boundary, and exact next action.

GitHub Repo + Issues/Projects/PRs and Fathom are the recommended, best-supported setup, not a vendor lock-in. Equivalent tools are valid when they provide the same durable linked state, permissions, history, and agent access. The framework kit is committed once into the project; every participant receives it through the shared repo, while their own orchestrator proves local readiness. One machine never certifies another.

Missing non-critical coverage produces `PROJECT_READY_WITH_LIMITS` with the exact safe boundary. Missing access that blocks the first route produces `BLOCKED_BY_ACCESS`; Vydykhai never claims team memory, alignment, or background recovery that it cannot observe.

The exact activation contract lives in [`docs/workflows/project-launch.md`](docs/workflows/project-launch.md).

## Start Here

- Russian operating core: [`docs/FRAMEWORK_RU.md`](docs/FRAMEWORK_RU.md)
- English operating core: [`docs/FRAMEWORK.md`](docs/FRAMEWORK.md)
- Changelog: [`docs/COLLABORATION_FRAMEWORK_CHANGELOG.md`](docs/COLLABORATION_FRAMEWORK_CHANGELOG.md)
- Origin and provenance: [`docs/PROVENANCE.md`](docs/PROVENANCE.md)
- Ownership notice: [`NOTICE.md`](NOTICE.md)
- Citation metadata: [`CITATION.cff`](CITATION.cff)
- Workflow index: [`docs/workflows/README.md`](docs/workflows/README.md)
- Repo-scoped skills: [`.agents/skills`](.agents/skills)
- Agent bootstrap contract: [`BOOTSTRAP.md`](BOOTSTRAP.md)

Historical snapshots remain available through Git releases and tags. Current skills route from the managed rules to the relevant workflow; the full overview is read when its meaning is needed.

## Install Into A Project

Give the agent the request above from a task attached to the target project. [`BOOTSTRAP.md`](BOOTSTRAP.md) contains the deterministic setup contract and the installer remains an internal implementation detail.

The installer writes only framework-managed files and one marked block in the target `AGENTS.md`. Project-specific rules stay outside that block. The agent reviews and validates the diff, prepares the setup branch or PR, and leaves merge under the project's normal policy.

The orchestrator applies `$project-launch`, registers the project and participants, proves the activation gates, creates the first compass and DOD, and chooses the next route. People do not need to select skills manually afterward.

## Shared Sync

Distributed Vydykhai needs one shared Git-backed project repo and durable tracker, even when the work is research, writing, design, or another non-code form of vibe work. GitHub Repo + Issues/Projects/PRs is the recommended and best-supported default. Another host or tracker is valid if it gives stable links, history, access control, participant-owned updates, and read/write access to each participant's orchestrator.

At launch, the agent records and tests this sync space plus the meeting-input route. Fathom is the recommended recorder when available; Read AI, tl;dv, another transcript service, team chat, or an approved manual summary can provide the same input. Prefer direct access for each relevant orchestrator; otherwise name one intake owner who publishes an approved traceable delta. A local notebook such as Obsidian remains an input or view unless it is shared, versioned, and agent-accessible.

After a meaningful meeting, each relevant participant can say `Process the latest meeting.` whenever they next resume. Their orchestrator reads the configured source, publishes only the material local delta, reconciles available packets in the tracker, and states what can continue; no fixed order or simultaneous attendance is required.

Give every person and agent only the access they need; never share credentials or use public-by-link access for private meeting material. If the repo/tracker or both direct and intake-owner source routes leave required work invisible, the orchestrator marks `SYNC_LIMITED`, names the missing visibility, and does not claim complete alignment for overlapping work.

## Update And Diagnose

During normal activity, each participant's orchestrator checks for a new Vydykhai version at most once every 24 hours. This is one small manifest request inside an already active session, not a background model run. When the version is current it stays silent. When a newer version exists, it reads every changelog entry after the installed version through the latest, oldest to newest. It reports `installed -> latest` and the number of releases, gives one concise product-impact line for every skipped release, then explains the combined effect here and puts the safest update window into next-best-action: now before the next dispatch or after a named task/checkpoint.

The orchestrator records the plan in Project State so the team prepares one update rather than duplicate work. At the chosen window, one focused maintenance task prepares or reuses the update branch, runs `update` and `doctor`, opens or refreshes the PR, and returns evidence. The orchestrator coordinates that task and reports the short delta; it does not perform the installation. Unfinished workers adopt at safe checkpoints or before resume; paused work stays paused, and matching files alone do not prove that a worker has read the instructions. After authorized merge, the active orchestrator verifies its own working directory: accepted project revision, installed version and source revision, current schemas, integrity through its own `doctor`, and reread updated core. A temporary update or merged-source worktree cannot certify the active context. If the active context cannot move cleanly, route bounded repair or confirmed rotation instead of changing the title or Project State early. No updater overwrites managed-file conflicts, changes rules silently mid-operation, or merges outside project policy. A major migration or safety-affecting update is raised explicitly; an ordinary compatible update does not force rotation. If upstream is unavailable, the check remains pending without blocking otherwise safe work.

Routine coordination is deliberately cheap. Current control facts live once in Project State, while boards and summaries are views; ordinary start, return, pause, and resume use deterministic checks rather than a new AI audit. Project Guard calls a maximum-reasoning evaluator only for a real anomaly, permits one bounded repair, and then stops visibly instead of repeating service work. Its compatibility reader consumes known older receipts without rewriting history. Memory changes are tried first on a few ordinary unhinted tasks; only indivisible obligations receive a deterministic application check, so an incomplete route is found before a broad evaluation consumes time and tokens.

## Agent Profiles

Vydykhai keeps strong reasoning where decisions need it and can use a cheaper proven model for focused work:

- **Orchestrator:** flagship/Low by default. If a control capability failure persists after one reframed targeted correction, temporarily use High; return to Low after verified recovery.
- **Discovery:** flagship/High for research, product/architecture decisions, and unresolved UX or visual direction.
- **Execution:** efficient bounded reasoning for a fully briefed task, mapped to `Low`, on a model proven for that kind of work.
- **Preparation (optional):** a low-cost model finds relevant code and earlier decisions under the orchestrator's direction. A fresh executor receives a checked packet; later information gaps return through the orchestrator without restarting the work. Existing sufficient context is reused; small tasks do not need another research pass.

The labels are environment mappings, not vendor requirements. Orchestration and unresolved Discovery retain flagship reasoning. Bootstrap records actual model/effort, capability evidence, date and fallback in Project State and rechecks them at setup, update, rotation, model rejection/deprecation and weekly while active. No automatic downgrade, memory rebuild or interruption of active work is required. A human may override a profile for a named scope. Reasoning depth never replaces tests, smoke, acceptance or human approval. Preparation can avoid repeated expensive searches; subscription savings depend on the complete accepted result and are not guaranteed by token prices.

## Human Interface

The normal interface is one personal orchestrator context and natural language:

```text
Start this project.
Continue this stream.
Process the latest meeting.
Check the work and continue.
What else could we do here?
```

The orchestrator chooses `$start-work`, `$daily-alignment`, `$accept-work`, Research Context, Lab Mode, Peer Compass Review, task dispatch, health review, or rotation as needed.

## Canonical Source

This repository is the canonical source for universal Vydykhai rules, workflows, skills, and tooling. Product repositories contain execution mirrors. Universal changes land here first; product-specific rules belong in the product repo outside framework-managed files.

## Agent Environments

Vydykhai is not tied to one agent product. Its canonical behavior lives in `AGENTS.md`, `.agents/skills/*/SKILL.md`, and `docs/workflows`. Bootstrap maps the current environment to:

- project instructions;
- native skill/rule invocation or a thin adapter;
- separate resumable agent contexts;
- stable context links or ids;
- shared durable memory;
- verification and exact-current-code smoke;
- handoff and acceptance results.

A context may be implemented as a thread, chat, session, run, workspace, or tracker-linked agent. If native skill discovery or context creation is unavailable, bootstrap creates the smallest native adapter that points to the canonical files and records the mapping in Project State. It must not duplicate the framework logic.

Files such as `agents/openai.yaml` are optional interface adapters. They do not own skill behavior and may be ignored by other environments.

## Privacy And Ownership

The public repository contains only reusable framework mechanics. Do not add meeting transcripts, credential or secret values, customer data, proprietary prompts, private product details, or internal context links. Project memory may retain only safe references to protected secret systems and private operational runbooks.

Vydykhai is source-available under the [PolyForm Small Business License 1.0.0](LICENSE.md). Qualifying small businesses may use, change, and redistribute covered framework material under its terms, including the required attribution. For uses not covered by that grant, request a [separate written commercial license](COMMERCIAL-LICENSING.md).

The license follows framework-managed documentation, skills, workflows, scripts, and templates imported into a product repository. It does not claim ownership of that product's code, data, private instructions, meeting records, or outputs.

Preserve the required notice: [`NOTICE.md`](NOTICE.md) in the canonical source or `docs/VYDYKHAI_NOTICE.md` in an installed framework copy. The software license does not grant rights in the project names or identity described in [`TRADEMARKS.md`](TRADEMARKS.md). External contributions follow [`CONTRIBUTING.md`](CONTRIBUTING.md).
