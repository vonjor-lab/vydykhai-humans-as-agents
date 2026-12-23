<!-- vydykhai:project-memory-graph v4 -->
Watermark: next-history-1
Operating Brief: docs/CONSTITUTION.md
Source ledger: this shadow graph, framework experiments only
Declared anchors: 12
Declared routes: 12
Declared nodes: 12
Last compaction: one finding per stable responsibility, history linked by revision
Last retrieval check: local readback only, no adoption or comparative claim

## Anchor Index
| ID | Kind | Canonical name / aliases | Scope | Documentation / implementation | Source / checked |
| --- | --- | --- | --- | --- | --- |
| ENT-GOAL | OUTCOME | накопленный результат | Каждая следующая задача сохраняет достигнутое с меньшими затратами | docs/CONSTITUTION.md | Final Patch / 57fe9f8 |
| ENT-MAINTAIN | OUTCOME | сохранение знаний | сохранение знаний | docs/FRAMEWORK_TRANSITION_PLAN.md | Final Patch / 57fe9f8 |
| ENT-EXECUTE | OUTCOME | выполнение задач | выполнение задач | docs/FRAMEWORK_TRANSITION_PLAN.md | Final Patch / 57fe9f8 |
| ENT-HANDOFF | OUTCOME | передача результата | передача результата | docs/FRAMEWORK_TRANSITION_PLAN.md | Final Patch / 57fe9f8 |
| ENT-WORK | MODULE | локальная правка / простая задача | локальная правка | contract: docs/workflows/context-preparation.md; implementation: scripts/work-focus.mjs | Final Patch / 57fe9f8 |
| ENT-RECALL | MODULE | поиск в памяти / найти прежнее решение | поиск в памяти | contract: docs/workflows/memory-recall.md; implementation: scripts/memory-route.mjs | Final Patch / 57fe9f8 |
| ENT-AUDIT | MODULE | ревизия памяти / восстановление истории / отклонённые эксперименты | ревизия памяти | contract: docs/workflows/framework-activation.md; implementation: scripts/adoption-step.mjs | Final Patch / 57fe9f8 |
| ENT-PROFILE | MODULE | выбор модели / возврат профиля | выбор модели | contract: docs/workflows/context-routing.md; implementation: scripts/control-profile-change.mjs | Final Patch / 57fe9f8 |
| ENT-PROOF | MODULE | проверка у получателя / защита результата | проверка у получателя | contract: docs/workflows/module-delivery.md; implementation: scripts/task-continuity.mjs | Final Patch / 57fe9f8 |
| ENT-KIT | MODULE | поставка платформы / чистая сборка | поставка платформы | contract: docs/workflows/module-contract-template.md; implementation: scripts/vydykhai.mjs | Final Patch / 57fe9f8 |
| ENT-LAB | MODULE | уборка экспериментов / временные файлы | уборка экспериментов | contract: docs/workflows/framework-orchestrator.md; implementation: scripts/control-host.mjs | Final Patch / 57fe9f8 |
| ENT-FLOW | CONTRACT | публичный пример / передача условий | Условие и контроль у каждого получателя | docs/workflows/memory-recall.md | Final Patch / 57fe9f8 |

## Entity Routes
| From | Relation | To | Applies / qualification | Source / checked |
| --- | --- | --- | --- | --- |
| ENT-MAINTAIN | serves | ENT-GOAL | сохранение знаний | docs/FRAMEWORK_TRANSITION_PLAN.md |
| ENT-EXECUTE | serves | ENT-GOAL | выполнение задач | docs/FRAMEWORK_TRANSITION_PLAN.md |
| ENT-HANDOFF | serves | ENT-GOAL | передача результата | docs/FRAMEWORK_TRANSITION_PLAN.md |
| ENT-AUDIT | serves | ENT-MAINTAIN | ревизия памяти | docs/FRAMEWORK_TRANSITION_PLAN.md |
| ENT-RECALL | serves | ENT-MAINTAIN | поиск в памяти | docs/FRAMEWORK_TRANSITION_PLAN.md |
| ENT-WORK | serves | ENT-EXECUTE | локальная правка | docs/FRAMEWORK_TRANSITION_PLAN.md |
| ENT-PROFILE | serves | ENT-EXECUTE | выбор модели | docs/FRAMEWORK_TRANSITION_PLAN.md |
| ENT-PROOF | serves | ENT-HANDOFF | проверка у получателя | docs/FRAMEWORK_TRANSITION_PLAN.md |
| ENT-KIT | serves | ENT-HANDOFF | поставка платформы | docs/FRAMEWORK_TRANSITION_PLAN.md |
| ENT-LAB | serves | ENT-HANDOFF | уборка экспериментов | docs/FRAMEWORK_TRANSITION_PLAN.md |
| ENT-WORK | produces | ENT-FLOW | Передать ожидаемое поведение и контроль | docs/FRAMEWORK_TRANSITION_PLAN.md |
| ENT-PROOF | consumes | ENT-FLOW | Повторить на текущей ревизии | docs/FRAMEWORK_TRANSITION_PLAN.md |

## Current Memory Nodes
### MEM-STEP - Сохранить прямой путь
- Type / status: REQUIREMENT / ACTIVE
- About: ENT-WORK
- Recall when: простая задача
- Because: Повторная подготовка расходует время
- Apply: Начать локально при известных условиях. При обнаружении внешней связи проверить контракт.
- Avoid: Повторно собирать тот же контекст
- Verify: Сравнить команды и результат на чистой копии
- Applies / exceptions: локальная правка
- Owner gate: none
- Return / close when: NOT_REQUIRED
- Relations: about -> ENT-WORK
- Source / checked: A8 Final 2b49523 / tests/acceptance/rc2-focus.mjs
### MEM-TRANSFER - Найти адресатов
- Type / status: REQUIREMENT / ACTIVE
- About: ENT-FLOW
- Recall when: передача условий
- Because: Граф может не знать о новом получателе
- Apply: Сверять условие с регистрациями и данными у всех затронутых получателей.
- Avoid: Считать список редактируемых файлов полным охватом
- Verify: Удалить один маршрут при сохранении регистрации
- Applies / exceptions: Условие и контроль у каждого получателя
- Owner gate: none
- Return / close when: NOT_REQUIRED
- Relations: about -> ENT-FLOW
- Source / checked: A7 6f4dfa2 / tests/memory-route.test.mjs
### MEM-CHECK - Сохранить прошлый случай
- Type / status: REQUIREMENT / ACTIVE
- About: ENT-PROOF
- Recall when: защита результата
- Because: Одно правило может требовать разных действий на разных границах
- Apply: Проверять новый, прежний и соседний случай у соответствующего получателя.
- Avoid: Переносить запрет из одного слоя в другой
- Verify: Сравнить чтение, применение и отказ раздельно
- Applies / exceptions: проверка у получателя
- Owner gate: none
- Return / close when: NOT_REQUIRED
- Relations: about -> ENT-PROOF
- Source / checked: RC3.2 1733acd / MEM237 S3
### MEM-LOOKUP - Восстановить вход в граф
- Type / status: REQUIREMENT / ACTIVE
- About: ENT-RECALL
- Recall when: почему забыли договорённость
- Because: Во всех восьми продолжениях исполнитель снова открыл архив. Передача проверенного решения не доказана.
- Apply: Показать применимые правила до чтения архива. Проверить изменившееся основание и всех получателей. При нехватке места сохранить условия и запреты либо явно остановить передачу.
- Avoid: Принимать пустой результат за отсутствие связей
- Verify: Сопоставить чтение до первой правки, поведение при неизменных данных и реакцию на замену источника.
- Applies / exceptions: поиск в памяти
- Owner gate: none
- Return / close when: NOT_REQUIRED
- Relations: about -> ENT-RECALL
- Source / checked: REUSE2310 / 12-sessions
### MEM-HISTORY - Разделить итог сборки и её находки
- Type / status: REQUIREMENT / ACTIVE
- About: ENT-AUDIT
- Recall when: что осталось от отвергнутой версии
- Because: Проверки на известных запросах могут не заметить пропажу отдельного результата. Совпадение структуры не доказывает правильность решения.
- Apply: Сверить источники с графом в обе стороны. Сохранить подтверждённую находку отдельно от решения о внедрении. Проверить её смысл по первоисточнику. Неподтверждённое оставить вне действующих правил.
- Avoid: Удалять историю после отказа от внедрения
- Verify: Исключить одно свидетельство из обеих копий и проверить, что независимая опись выявит пропуск.
- Applies / exceptions: ревизия памяти
- Owner gate: none
- Return / close when: NOT_REQUIRED
- Relations: about -> ENT-AUDIT
- Source / checked: Next / c067141e5725a2a979c3a680c4fd987dca2aab7e
### MEM-HANDOVER - Подтверждение применения
- Type / status: REQUIREMENT / ACTIVE
- About: ENT-AUDIT
- Recall when: передача новому участнику
- Because: Отправка и установка не подтверждают понимание
- Apply: Подтвердить актуальную ревизию, открытые обязательства и использование результата новым участником.
- Avoid: Считать отправку доказательством приёмки
- Verify: Новый участник продолжает задачу с прежней границы без подсказки автора
- Applies / exceptions: ревизия памяти
- Owner gate: none
- Return / close when: NOT_REQUIRED
- Relations: about -> ENT-AUDIT
- Source / checked: Shared memory 9f7dc78 / Visible owner d7bdade
### MEM-ACCESS - Восстановить возможность доступа
- Type / status: REQUIREMENT / ACTIVE
- About: ENT-AUDIT
- Recall when: восстановить доступ
- Because: После перерыва полномочия могли измениться
- Apply: Хранить указатель и область прав, подтверждать доступ через владельца.
- Avoid: Записать значение секрета в граф
- Verify: Без разрешения действие остаётся заблокированным
- Applies / exceptions: ревизия памяти
- Owner gate: none
- Return / close when: NOT_REQUIRED
- Relations: about -> ENT-AUDIT
- Source / checked: A8 acceptance 90990b6 / RC3.1 0410a6e
### MEM-MODEL - Уважать ручной выбор
- Type / status: REQUIREMENT / ACTIVE
- About: ENT-PROFILE
- Recall when: возврат профиля
- Because: Продолжение могло наследовать временное усиление
- Apply: Выбор пользователя сохраняется. После разового усиления вернуть исходную пару при отсутствии нового решения.
- Avoid: Делать усиление постоянным
- Verify: Проверить реальный профиль следующего вызова
- Applies / exceptions: выбор модели
- Owner gate: none
- Return / close when: NOT_REQUIRED
- Relations: about -> ENT-PROFILE
- Source / checked: Final Patch 57fe9f8 / tests/visible-direct.test.mjs
### MEM-DELIVER - Проверить воспроизводимость
- Type / status: REQUIREMENT / ACTIVE
- About: ENT-KIT
- Recall when: чистая сборка
- Because: Подготовленная среда может скрыть недостающую зависимость
- Apply: Проверить получение полного состава через объявленные источники с пустым кешем на точной ревизии.
- Avoid: Дублировать общую библиотеку, требовать необещанный автономный режим
- Verify: Изъять доступ к соседней лаборатории, повторить штатный запуск
- Applies / exceptions: поставка платформы
- Owner gate: none
- Return / close when: NOT_REQUIRED
- Relations: about -> ENT-KIT
- Source / checked: Closed modules c9cc98e / docs/workflows/module-delivery.md
### MEM-CLEAN - Сохранить доказательства
- Type / status: REQUIREMENT / ACTIVE
- About: ENT-LAB
- Recall when: уборка экспериментов
- Because: Промежуточный каталог может быть единственным источником результата
- Apply: До разрешённой уборки установить владельца, зависимые процессы и место хранения принятого результата и наблюдений.
- Avoid: Удалять по возрасту или имени
- Verify: После уборки воспроизвести результат и найти вывод эксперимента
- Applies / exceptions: уборка экспериментов
- Owner gate: none
- Return / close when: NOT_REQUIRED
- Relations: about -> ENT-LAB
- Source / checked: Lab lifecycle ee98c21 / docs/FRAMEWORK_TRANSITION_HISTORY.md
### MEM-COST - Гипотеза об окупаемости
- Type / status: IDEA / DORMANT
- About: ENT-AUDIT
- Recall when: окупаемость ревизии
- Because: Последняя правка в S2 заняла меньше времени, чем у Final Patch, но вся серия дольше
- Apply: Сравнить полную стоимость первой ревизии и дальнейших принятых задач.
- Avoid: Обещать снижение затрат до повторного измерения
- Verify: Повтор на независимых сценариях
- Applies / exceptions: ревизия памяти
- Owner gate: none
- Return / close when: NOT_REQUIRED
- Relations: about -> ENT-AUDIT
- Source / checked: MEM237 S2 / downstream savings unproven
### MEM-8a53465a492cc3bb - запись нового решения
- Type / status: DECISION / ACTIVE
- About: ENT-RECALL
- Recall when: запись нового решения
- Apply: Владелец передаёт условие, основание и источник. Программа оформляет черновик. Независимый проверяющий задаёт решение и проверку один раз, сверяет с оригиналом и указывает основания. Разрешение на действие проверяется отдельно.
- Because: Пропуск в старом реестре помешал проверить исправление в новой копии.
- Verify: Повторить запись без дублирования. Сменить исполнителя и проверить применение на новом входе.
- Avoid: Редактировать служебные поля графа для передачи обычного решения
- Applies / exceptions: запись нового решения
- Source / checked: Reuse / f6fe5a5a892533b9c3298e4ed34b7237c7b8fd64
- Owner gate: none
- Return / close when: NOT_REQUIRED
- Relations: about -> ENT-RECALL

## Source Coverage Ledger
| Source / participant | Range / revision | Anchors | Current nodes | Coverage | Gap / supersession | Checked |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | 595aa6a0f7ba0210bf00871a5f8d08d1efb188a6 | ENT-WORK | MEM-STEP | COVERED | Единственный следующий шаг и безопасный возврат | git / 595aa6a |
| A2 | 78ab72cfaa5f6519cf50290f3f2ab025c86de03e | ENT-FLOW | MEM-TRANSFER | COVERED | Транзитивные последствия и обратный поиск | git / 78ab72c |
| A3 | 2673256874f2e8ce075c5c6322d662647c4befa1 | ENT-WORK | MEM-STEP | COVERED | Короткая передача с привязкой к заданию | git / 2673256 |
| A4 | 392cd4dc36f2ce90cbb114bd22696c47a1b1c056 | ENT-PROOF | MEM-CHECK | COVERED | Сравнение с исходным обещанием | git / 392cd4d |
| A5 | 6cf2059ef9163b45c437b84efe11c12969caa099 | ENT-PROOF | MEM-CHECK | COVERED | Пример и контроль на стороне получателя | git / 6cf2059 |
| A6 | 3d20643c9d67c320f703343b9ce48f60bab86388 | ENT-FLOW | MEM-TRANSFER | COVERED | Проверить реальных получателей вне карты | git / 3d20643 |
| A7 | 6f4dfa233a5bee4cd92116e0fb885a28632070c4 | ENT-PROOF | MEM-CHECK | COVERED | Повторно использовать подготовку с неизменными входами | git / 6f4dfa2 |
| A8 | 5476e49ec54bc1d4fb0b88880fec842b0356e4b9 | ENT-WORK | MEM-STEP | COVERED | Ограничить исправление измеренным отличием | git / 5476e49 |
| A9 | 98e3285326bd7a707712dead00473ac8b9e304a6 | ENT-RECALL | MEM-LOOKUP | COVERED | Подсказка по инвентарю не гарантирует применимость | git / 98e3285 |
| A10 | 9e9b8dc84baf0c8a937a457159d1944da3e01fed | ENT-RECALL | MEM-LOOKUP | COVERED | Разделить отсутствие знания и промах поиска | git / 9e9b8dc |
| A8 Integration | 8871516f7606e888c95ef4b549e0726ad2b0eef0 | ENT-AUDIT | MEM-HISTORY | COVERED | Восстановление маршрута по независимым источникам | git / 8871516 |
| A8 acceptance | 90990b6946eaac95bfaee387d4e0d16920932e8f | ENT-AUDIT | MEM-ACCESS | COVERED | Проверка доступа после перерыва | git / 90990b6 |
| A8 Final | 2b49523281c982268fd64f13c59cd8de9bd5f837 | ENT-WORK | MEM-STEP | COVERED | Локальный путь и сохранение прежних результатов | git / 2b49523 |
| RC1 | 0f2c46d98046f81aa6d81d8b0d673c15081d1cb3 | ENT-KIT | MEM-DELIVER | COVERED | Раздельно проверять установку и применение | git / 0f2c46d |
| RC2 | 15249879b626887003462c69d8e6087cc3e84c22 | ENT-AUDIT | MEM-ACCESS | COVERED | Подтверждать права у владельца | git / 1524987 |
| RC3 | e80e8a5cee754097ed83f220c003523a8dacb19d | ENT-AUDIT | MEM-HISTORY | COVERED | Возобновлять проверку в частной копии | git / e80e8a5 |
| RC3.1 | 0410a6e18f1f0e9b4780bfa4dfe0e17c719ff0a9 | ENT-AUDIT | MEM-ACCESS | COVERED | Блокировка доступа сохраняется после чтения правила | git / 0410a6e |
| RC3.2 | 1733acde816272473c7dd64a3f73e07ead508027 | ENT-PROOF | MEM-CHECK | COVERED | Связывать публичный пример с проверкой на границе | git / 1733acd |
| Final pilot | 65cdfeca9454aac912be2fa11c59375714ffd831 | ENT-WORK | MEM-STEP | COVERED | Повторная подготовка только при изменении оснований | git / 65cdfec |
| Final Patch | 57fe9f8bb10fccbbe484867b94a393a1c302ce3f | ENT-PROFILE | MEM-MODEL | COVERED | Выбор пользователя действует и на прямом продолжении | git / 57fe9f8 |
| Lean | db66801a8747f8d71df9ad8d3982eac51c2cd265 | ENT-PROFILE | MEM-MODEL | COVERED | Проверять пару модель и усилие на границе вызова | git / db66801 |
| Closed modules | c9cc98e22b7db93ba5b4503d9e62ed122625064f | ENT-KIT | MEM-DELIVER | COVERED | Чистая проверка границы сборки | git / c9cc98e |
| First Pass | 1f83553b398790c2ab3f30509536f8d954b4f17d | ENT-PROOF | MEM-CHECK | COVERED | Сохранённый случай нужен до первого изменения | git / 1f83553 |
| Native | 83b974f2ef6bd66f21d6f0c510ef4466ff1a8258 | ENT-WORK | MEM-STEP | COVERED | Отделять прямую работу от подготовки | git / 83b974f |
| Direct | 59821c51196e07fde6e5994da48a0c8e41ba0bff | ENT-FLOW | MEM-TRANSFER | COVERED | Связи сверяются с результатом у получателя | git / 59821c5 |
| Guarded comparison | fd2bff39b8b9062ec1a70dcfa9cb1d9026118664 | ENT-PROFILE | MEM-MODEL | COVERED | Проверка реального возврата к профилю | git / fd2bff3 |
| Retained | 661e69ec6719ed528c347f3558eab0ab445f2601 | ENT-PROOF | MEM-CHECK | COVERED | Прежний результат проверяется после доработки | git / 661e69e |
| Lab lifecycle | ee98c21e55e44bce633773a18332b4d612a1bd3e | ENT-LAB | MEM-CLEAN | COVERED | Сохранить доказательство до уборки эксперимента | git / ee98c21 |
| Memory | 0ed768b6bf38e6cd71aafefc52b97b4f31a3d79a | ENT-AUDIT | MEM-HISTORY | COVERED | Обход строк и повтор запросов в черновике | git / 0ed768b |
| Audit 2.1.18 | 07e6141705353fe442f7b721fdf6df2b2e375cec | ENT-WORK | MEM-STEP | COVERED | Восстанавливать подготовку с достигнутого шага | git / 07e6141 |
| Evidence 2.1.19 | e030ac0eaa10cc1da185466cad8c9a72bfe79342 | ENT-WORK | MEM-STEP | COVERED | Сохранять ограничения наблюдения при продолжении | git / e030ac0 |
| Clean consumer | 5dfc432a7088092d92dcae7c3eba990aaf27e36d | ENT-KIT | MEM-DELIVER | COVERED | Использовать принятые ревизии производителей | git / 5dfc432 |
| Shared memory 2.2.1 | 9f7dc786dc6e687981361f49f7c647608197285a | ENT-AUDIT | MEM-HANDOVER | COVERED | Убедиться, что каждый участник применил согласованное решение | git / 9f7dc78 |
| Increment 2.1.68 | f05cdf0e9859ee219993dc542a7ca8cc68795064 | ENT-PROOF | MEM-CHECK | COVERED | Проверять полезный сквозной результат изменения | git / f05cdf0 |
| Reproducible delivery | cb56dc155b3d050264547a195411e85f597ae8ea | ENT-KIT | MEM-DELIVER | COVERED | Возобновить с принятого результата и связанных доказательств | git / cb56dc1 |
| Visible owner | d7bdadefc4a6f3a8d9d4c760b81d06df7c323f2e | ENT-AUDIT | MEM-HANDOVER | COVERED | Подтверждать передачу независимым чтением | git / d7bdade |
| Standalone pilot | ace30a28d93c7b841e74bf332326467dc6fab8ad | ENT-AUDIT | MEM-HANDOVER | COVERED | Согласование владельца и сохранение незавершённых назначений | git / ace30a2 |
| MEM237 | S1-S4 | ENT-GOAL, ENT-MAINTAIN, ENT-EXECUTE, ENT-HANDOFF, ENT-RECALL, ENT-AUDIT, ENT-PROOF | MEM-LOOKUP, MEM-COST, MEM-HISTORY, MEM-CHECK | COVERED | Keep Final Patch. No rollout. | independent report / 33 sessions incl. one incomplete |
| Next | c067141e5725a2a979c3a680c4fd987dca2aab7e | ENT-AUDIT | MEM-HISTORY | COVERED | Review decision and behaviour | Next / c067141e5725a2a979c3a680c4fd987dca2aab7e |
| NEXT238 | S1-S4 | ENT-RECALL | MEM-8a53465a492cc3bb | COVERED | Review decision and behaviour | NEXT238 / S1-S4 |
| Continuity | 5773195eca3b73a0b5fbbf0e92c9275bc5741c1b | ENT-RECALL | MEM-8a53465a492cc3bb | COVERED | Review decision and behaviour | Continuity / 5773195eca3b73a0b5fbbf0e92c9275bc5741c1b |
| CONT239 | 27-sessions | ENT-RECALL | MEM-LOOKUP | COVERED | Review decision and behaviour | CONT239 / 27-sessions |
| Reuse | f6fe5a5a892533b9c3298e4ed34b7237c7b8fd64 | ENT-RECALL | MEM-8a53465a492cc3bb | COVERED | Review decision and behaviour | Reuse / f6fe5a5a892533b9c3298e4ed34b7237c7b8fd64 |
| REUSE2310 | 12-sessions | ENT-RECALL | MEM-LOOKUP | COVERED | Review decision and behaviour | REUSE2310 / 12-sessions |

## Pending Memory Events
| Event | Trigger | Before / Now / Why | Anchors | Miss | Action | Source | State |
| --- | --- | --- | --- | --- | --- | --- | --- |

## Live Retrieval Probes
| Slot | Raw trigger | Expected route | Observed evidence | Result / checked | Regression source |
| --- | --- | --- | --- | --- | --- |
| CURRENT | простая задача | check MEM-STEP !ENT-KIT | tests/acceptance/next-review.mjs | PASS / local retrieval only | frozen experiment inventory |
| NEXT | чистая сборка | check MEM-DELIVER !ENT-WORK | tests/acceptance/next-review.mjs | PASS / local retrieval only | frozen experiment inventory |
| CROSS_DOMAIN | локальная правка | check ENT-WORK>ENT-FLOW>ENT-PROOF MEM-CHECK MEM-TRANSFER | tests/acceptance/next-review.mjs | PASS / local retrieval only | frozen experiment inventory |
| PRIOR_MISS | что осталось от отвергнутой версии | check MEM-HISTORY !MEM-COST | tests/acceptance/next-review.mjs | PASS / local retrieval only | frozen experiment inventory |

## Legacy Source Map
| Previous id or artifact | Current anchor/node(s) | Coverage | Recall / action check |
| --- | --- | --- | --- |
| advisor-a8-adoption-rc2 | MEM-HISTORY | same SHA as A8 Integration | preserve alias |
| visible-profile-return | MEM-STEP | same SHA as Final pilot | preserve alias |
<!-- vydykhai:project-memory-graph:end -->
