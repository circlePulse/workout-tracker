# The program builder

**Status:** design notes. Nothing here is implemented, and no code has been written against it.
This records a design conversation so the thinking survives the gap before the work starts.

Each conclusion is marked:

- **Decided** — settled, and the rest of the design leans on it.
- **Recommended** — argued for here, not yet agreed.
- **Open** — a real question with no answer yet.

The current program's rules come from `program_spec.md` (OneDrive, `Riverburst/post-ramadan/`).
This project generalises *past* that document: the spec stays the source of truth for the program
that exists today, and becomes one program among many the app can express.

---

## The goal

A screen for building your own training programs — drag-and-drop, abstract enough to express a wide
range of programs rather than variations on one. Stated plainly: **a drag-and-drop programming
language**, with settings exposed to whoever uses the finished program, in the way Blender's
Geometry Nodes exposes a node group's inputs as a clean modifier panel.

---

## 1. What the project actually is

The visible half is an editor. The real work is underneath it: **turning `engine.ts` from *a
program* into *an interpreter for programs***.

Today the program is not data. It is code and constants:

- `BLOCKS`, `ACCESSORIES`, `HOLDS`, `ISOLATION_SCHEDULE` are hard-coded TypeScript tables
- `S1_WEEKLY_JUMP`, `S1_MONTHLY_JUMP`, `HOLD_SET_DROP`, `HOLD_CLEAN_SESSIONS_REQUIRED`,
  `HOLD_PROGRESS_INCREMENT` are module constants
- Block A/B, months 1-4, weeks 1-4, a five-slot `DAY_SEQUENCE` and `S1 | S2 | MAINT` are baked
  into the type system
- `ChangeEffect` is a closed union of exactly three targets (accessory, barbell, hold)

None of that survives "make your own program". The engine has to grow a **program definition it
reads at runtime**, and `ProgramState` has to split cleanly into *what the program is* and *where I
am in it*.

**Decided.** That split is the foundation. It is a refactor, not a feature: no new screens, nothing
visible, and all 173 existing tests should still pass when it is done.

### The test suite is the acceptance criteria

The engine tests pin the spec's tables verbatim (734 lines against 1,211 lines of engine). That is
an unusually strong asset here, because it converts a vague goal into a checkable one:

> **Milestone:** the new data-driven engine reproduces the current program exactly, with the
> existing test suite unchanged and green.

If that passes, the interpreter is correct for at least one real program. Everything after it is
expansion rather than rewriting.

---

## 2. Three layers, three shapes

The single most important structural decision. Each layer gets the shape that fits what it
actually is, rather than forcing one editor metaphor over everything.

| Layer | What it does | Natural shape | Editor |
|---|---|---|---|
| **Pipeline** | composes and transforms a whole program | ordered list, later maybe a graph | modifier stack / node canvas |
| **Rules** | progression logic — when weight goes up, what resets a streak | tree | blocks |
| **Expressions / fields** | per-set and per-session values | tree | nested blocks |

```
  PIPELINE          [Template] -> [Wave S1] -> [Deload wk4] -> [Accessories] -> Plan
                                                   |
  RULES                        each slot references a progression
                                                   |
                               on session_complete {
                                 if top_set.reps >= threshold { ... }
                               }
                                                   |
  FIELDS                       reps(i) = top_reps - i
```

**Decided.** Nothing is fighting its natural shape, and the layers can be built in sequence rather
than all at once.

---

## 3. Layer 1 — the pipeline

A program is built by starting from a source and applying an ordered series of transforms.

### What flows through the pipe

Three candidates were considered:

| Candidate | Verdict |
|---|---|
| **The AST** — transforms rewrite the program definition | **Rejected.** This is macro expansion, and it inherits every macro problem: order-dependent rewrites that conflict invisibly, over a value nobody can eyeball. |
| **The day's prescription** | **Rejected.** Too late and too narrow. You cannot express "deload week 4" on a value that only knows about today. |
| **The unrolled plan** — the whole schedule materialised | **Decided.** |

**Decided: the plan flows.** The reason is the same one that makes Geometry Nodes legible —
geometry is a concrete structure you can *look at* at every stage. The plan has that property and
better, because it is small: 4 months x 4 weeks x 5 days is 80 sessions per block. The entire thing
can be materialised and rendered as a table.

The wrinkle: a training plan is not fully static, because weights depend on what was actually
lifted. The resolution is that **the plan carries structure and rules, not resolved numbers** —
slots, set and rep schemes, intensity expressions, which progression is attached. Numbers resolve at
run time against state, or at edit time by running the forward simulation from a hypothetical start.

### Selection + field + operation

**Decided.** The idiom worth stealing from Geometry Nodes, and where its power actually comes from.

| Part | Meaning | Example |
|---|---|---|
| **Selection** | which sessions or slots | `week == 4`, all S1 slots, every squat, days tagged THU |
| **Field** | a value computed per selected element | `intensity = base * 0.9^week` |
| **Operation** | what to do | set / multiply / insert / remove / replace |

A startling number of "features" collapse into one generic node:

- **Deload** — select `week == 4`, multiply intensity by 0.6
- **Wave** — select S1 slots, set intensity = f(week)
- **Exercise swap** — select squat slots, replace exercise
- **Taper** — select last two weeks, multiply set count
- **Add accessory day** — select THU, insert slot

### A plausible v1 node set

Eight, and they cover a lot:

1. `Source / Template` — produces a plan (empty, or an N-weeks x M-days skeleton)
2. `Insert` — selection plus what to add
3. `Set Attribute` — selection plus attribute plus field
4. `Remove` — selection
5. `Replace Exercise` — selection plus replacement
6. `Repeat` — tile a sub-plan N times with the index available as a field
7. `Append` — join two plans in sequence (Block A then Block B)
8. `Group Input / Output` — the exposed-parameter interface

`Repeat` is the underestimated one. It is how you author one week and get sixteen, and it is what
makes waves expressible without unrolling them by hand.

### v1 should be a modifier stack, not a node canvas

**Recommended.** The distinction that matters: **dataflow is the semantics; the canvas is one
presentation of it.** Blender ships both — the modifier stack and geometry nodes — and the stack is
what most people use most of the time.

Nearly every real program is one source plus two to five transforms. That is a linear chain, which
is a *list*. Rendered as a vertical stack of cards it needs no canvas, no pan/zoom, no wires, no
stored coordinates and no edge routing — and unlike a node canvas it is usable on a phone. Roughly a
tenth of the UI work for most of the expressiveness.

It upgrades cleanly. When branching is genuinely needed — building upper and lower sub-plans and
interleaving them — either add a canvas over the same semantics, or add a card containing a nested
stack. Nothing built now is thrown away, because the semantics were dataflow the whole time.

### The inspector is load-bearing, not a nicety

**Decided.** Pipelines are order-sensitive: deload-then-wave is not wave-then-deload. Geometry Nodes
gets away with this because you see the geometry change at every step. Without that, a pipeline is
strictly *worse* than a form, because the order matters and you cannot see why.

So if the stack ships, the plan viewer ships with it. Select any card, see the schedule as it exists
at that point. Two things to do better than Geometry Nodes does:

- **Show the affected count on every card.** "Applies to 0 slots" is the most confusing failure mode
  in GN — a transform silently no-ops because an earlier node removed what it selected, and nothing
  says so.
- **Show what changed, not just the result.** Highlight the slots this card touched. Diff, not state.

### Exposed parameters belong at the pipeline level

**Decided.** Expose `training max`, `weeks per block`, `deload intensity`, `accessory volume` on the
pipeline's Group Input, and the whole program becomes a template someone instantiates with a form.

That is the Geometry Nodes modifier experience applied to an entire training program, and it is a
better home for exposed parameters than individual progressions, because it is the level at which
people actually want to tweak a program.

---

## 4. Layer 2 — the rule language

### Blocks, not nodes

**Decided.** These are different things and the distinction decides how the project goes.

**Node graphs** (wires between boxes) work when the graph *is* the meaning — signal chains, shader
graphs, ETL. They are a disaster for control flow, because 2D layout has no canonical reading order.
You get Unreal Blueprint spaghetti: understanding it means tracing wires, and wires cross. Past
roughly thirty nodes it is unreadable, with no refactoring story.

**Blocks** (Scratch, Blockly) snap into a **tree**. One parent, vertical order, no wires, no
routing, no crossings. Shape encodes type, so invalid programs are literally unassemblable — a
boolean is a hexagon and only fits a hexagonal socket. The editor cannot produce a syntactically
invalid program, which removes an entire category of work.

Progression rules are nested conditionals. That is a tree.

The supporting evidence is Blender's own: Switch nodes, Repeat Zones and Simulation Zones are the
most confusing part of Geometry Nodes by a wide margin, because a for-loop drawn as a box you wire
through is a worse for-loop. Control flow was bolted onto a dataflow language reluctantly and it
shows. Building a rule editor as a node graph means building *that* part of GN and none of the part
that is beautiful.

### Rules emit effects as values

**Decided**, and forced by the app's existing UX. "Nothing is applied silently" means every change
must be shown, individually accepted or declined, and optionally scheduled. Rules therefore
**cannot mutate state**. They evaluate to *proposed effects as data*:

```
when session_complete:
  if top_set.reps >= threshold:
    propose increase(weight, +increment) label "threshold hit"
    propose reset(top_reps, to: reset_top_reps)
```

Pure functions from `(program, state, session)` to a list of effects. Trivially testable, and the
accept/decline/schedule machinery already built works unchanged. The UX promise and good language
design point the same way here.

### Total, not Turing-complete

**Recommended**, strongly. No unbounded loops. Bounded iteration only — over the sets in an
exercise, the exercises in a day, the last N sessions — plus table lookups for things like the FPP
ladder. That is enough for every progression scheme considered.

What totality buys is disproportionate:

- **Static validation.** You can prove a program terminates and produces a prescription for every
  reachable position. Nothing hangs in the gym.
- **Forward simulation.** Run the whole program sixteen weeks ahead, instantly, at edit time.

The second is the feature that sells the builder. Nobody can reason about a progression scheme in
the abstract; everybody can read a table of what it actually prescribes.

### The debugger is provenance over the simulation

**Recommended.** Visual languages die on debuggability — no `console.log`, no breakpoints. The
substitute here is better: the program is deterministic and fast, so simulate forward and let every
prescribed number trace back to the rule that produced it. Tap `150 lb` in week 3 and the block that
computed it highlights. That is the stack trace. If only one debugging affordance gets built, this
is it.

### Types are shapes, and units are types

**Decided.** Rough type list to design against:

`Weight` · `Reps` · `Seconds` · `SetCount` · `Percentage` · `ExerciseRef` · `Position` (block /
month / week / day) · `SessionData` · `Predicate` · `Effect`

Weight, reps and seconds are all numbers, and adding reps to a weight is nonsense. Text languages
usually shrug at this. A block language gets **unit-typed numerics for free** — different shape,
different colour, does not fit the wrong socket. This is the case where the visual form is genuinely
*better* than text rather than merely friendlier, and it is the strongest argument for the whole
approach.

The app already cares about this distinction: per-slot weight memory keeps a heavy RDL triple and
its lighter eights apart. The language should encode what the code already believes.

### The abstraction trap, and the escape hatch

"Abstract enough for a large variation" converges on "a general-purpose programming language"
faster than expected. The in-house stress test is the Fighter Pull-up ladder: a lookup table indexed
by (table, day), a five-cycle retest, back-off weeks, and a 3RM-to-5RM graduation. Expressing that
in nodes needs table-lookup nodes, counters and branching — at which point you have built a language
and drag-and-drop is a *worse* editor for it than text.

Note that `fpp.ts` already lives outside the general accessory/hold machinery. **Recommended** read:
that is the design saying some progressions are code, not data. The escape hatch is a library of
progression types implemented in TypeScript that programs pick and parameterise, with the honest
admission that genuinely novel progressions are code.

### Parameterised progressions are the standard library

**Decided.** This is not an alternative to the language — it is the language's stdlib.
Double-progression, linear, wave-with-monthly-reset, ladder-table ship as composed blocks written
*in* the language.

The payoff of AST-first design: the parameter form and the block canvas become two projections of
the same object. Pick a template and fill in numbers, or open it up and rewire it, with no second
implementation.

### A corpus of real programs is the language's test suite

**Recommended.** Pick five to eight published programs — 5/3/1, GZCLP, Texas Method, a Smolov block,
Starting Strength, plus the current one — express each in the IR, and pin their prescriptions in
tests.

That corpus is what stops both under-abstraction (cannot express Texas Method's weekly
volume/intensity/PR structure) and over-abstraction (adding blocks no real program needs). It is the
same discipline the engine tests already use, applied one level up — and "can it express Smolov?" is
a far better design question than "is it abstract enough?"

---

## 5. Layer 3 — fields

**Decided**, and the deepest idea taken from Geometry Nodes: the diamond socket, a value evaluated
*per element* rather than once.

Two functions in the engine today:

```ts
accessorySetReps(topReps, sets, 'descending')  // reps(i) = topReps - i
holdSetSeconds(topSeconds, sets)               // seconds(i) = topSeconds - 5i
```

Those are two hard-coded special cases of one idea: **a per-set expression over the set index**.
Make that first-class and descending reps, flat reps, the -5s hold drop, pyramids, ascending
clusters and drop sets all become the same mechanism with different expressions. A large share of
the wanted "variation" falls out of one abstraction instead of dozens of blocks.

Circle versus diamond — constant versus per-set function — is worth encoding in socket shape from
day one, exactly as Blender does.

---

## 6. Two editors, one AST

**Decided.** Both a block editor and a text editor are exposed, and the creator chooses.

### Neither form may be a superset of the other

**Decided**, and this is the rule the whole thing hangs on. One AST, two projections, *isomorphic*:
every program expressible in one is expressible in the other, exactly.

The standard failure is Blockly's — blocks generate code one-way, text edits cannot come back, so
the text view is a read-only export and the two drift. The subtler failure is letting text be more
powerful "just for escape hatches"; then any text edit can produce a program with no block
rendering, you need a grey "raw code" block, and the block editor quietly becomes second-class.

MakeCode is the proof it can work — micro:bit projects genuinely toggle between blocks and
TypeScript, editing either side. But MakeCode retrofitted blocks onto real TypeScript, which is why
it needs fallback states. Designing both at once over a small total language means true isomorphism
is available here. That is a better position, and worth protecting.

### Blocks are what make dual editing feasible

A node graph stores coordinates. Node positions and wire routing are real state with no textual
equivalent — carried as metadata that goes stale the moment the text is edited, and "where do the
nodes go when text adds a new one?" has no good answer.

Blocks are a tree. Layout is *derived*, not stored. There is nothing to round-trip but the AST.

### Canonical formatting, always

**Recommended.** The gofmt model: one legal formatting, no options, applied on every view switch and
every save. Edit text, go to blocks, come back — the text must be predictable, and the only reliably
predictable thing is "always canonical".

Comments must be **real AST nodes with a block form** (a comment block, or a note attached to a
block). Losing comments in a round trip is the thing users are furious about, and the reason naive
AST round-tripping gets abandoned.

### Do not make JSON the text surface

**Decided.** JSON is a serialisation format, not a language surface — no comments,
punctuation-heavy, miserable to hand-write. Sketch:

```
progression "Double Progression" {
  param top_reps:  Reps   = 8 (1..30)
  param threshold: Reps   = 12
  param increment: Weight = 5lb
  param reset_to:  Reps   = 8

  on session_complete {
    // the number you actually chose beats the scheme's
    if top_set.reps >= threshold {
      propose weight += increment  as "threshold hit"
      propose top_reps = reset_to
    }
  }
}
```

Units in literals (`5lb`, `30s`, `65%`) fall out of the unit-typed sockets and make the text
self-documenting.

**Storage: the AST is canonical**, with text generated deterministically. That keeps the text form
stable enough to double as the *share* format — far more readable than JSON for handing a program to
someone, and it round-trips exactly.

### Prove the isomorphism with property tests

**Recommended.**

```
parse(print(ast))  === ast     // for any AST
print(parse(text)) === text    // for canonically-formatted text
```

Generate random ASTs and round-trip them both ways. That pair is the entire trust foundation for
dual editing, and it fits the existing suite's habit of pinning behaviour exactly rather than
approximately. Green means switching views is safe *by construction* rather than by vigilance.

### The isomorphism doubles as language discipline

**Decided**, and it solves the abstraction-creep worry from section 4. **Every new construct must
have a block form, or it does not ship.** "Can this be a block a person assembles?" is a much harder
gate than "can I add a keyword?", and it is exactly the pressure that keeps a DSL small.

The dual editor is not extra scope competing with language discipline. It *is* the language
discipline, made structural.

### Practical notes

- **The parser's cost is in its errors.** Recursive descent for a language this small is a few
  hundred lines. Good errors — line, column, what was expected, recovery so one typo does not
  cascade — is where the work actually is. A DSL with bad error messages gets abandoned after two
  frustrating edits.
- **Text has an invalid state; blocks do not.** Switching to blocks with a parse error must be
  blocked with a clear message pointing at the failure. That asymmetry needs designing rather than
  discovering.
- **Watch the bundle.** CodeMirror 6 would roughly double the current 229 KB of JS. The fonts were
  inlined specifically so a bad gym connection could not degrade the app; spending that budget on an
  authoring surface never opened on the gym floor is backwards. Either lazy-load the editor route,
  or start with a textarea plus the highlighted-`<pre>`-underneath trick, which would also match the
  app's typography instead of importing someone else's.
- **The underrated reason to have text at all:** it is the debugging surface (reading beats clicking
  when something is wrong), the format to paste when asking for help, and the form an LLM can read
  and write. Building a corpus of published programs is dramatically faster generated from text and
  validated against pinned prescriptions than assembled by hand.

---

## 7. What Geometry Nodes gives us, and what it does not

The original inspiration, and specifically **the way node groups expose settings**.

Worth being precise about why GN's graph works where it does: **geometry genuinely flows through it
and gets transformed.** The topology *is* the meaning. That is the case node graphs are built for,
and it is why the pipeline layer here is dataflow while the rules layer is not.

### Maps across cleanly

| Geometry Nodes | Here |
|---|---|
| geometry | the plan |
| fields (diamond sockets) | per-set and per-session expressions |
| node groups | parameterised transforms and progressions |
| modifier panel | exposed parameters |
| socket metadata — default, min, max, subtype | same, plus units |
| asset library | shareable programs (export/import JSON already exists) |
| live viewport | forward simulation |

### Already half-built

`AccessoryDef` carries `resetTopReps`, `threshold`, `increment` and `pushDay`, and `SettingsView`
renders forms over them. **That is the exposed-parameter surface of a hard-coded node group.** The
project is promoting the body from TypeScript to language while keeping a panel already validated in
daily use.

### Two things to fix while copying

- Support **value-returning custom blocks**, not just statement ones. Scratch's "Make a Block" has
  no reporter equivalent and it is a real limitation.
- Make groups **nestable**, so a "5/3/1 wave" can be built from "linear increment" rather than
  duplicated.

### What does not transfer

There is no "main geometry stream" in a training program. GN's left-to-right pipeline works because
one object is progressively transformed; here, rules fire over time against state. The pipeline
metaphor applies to *composing the plan* and stops there — do not force it further.

---

## 8. What breaks downstream

The parts that are easy to forget when scoping this.

- **Proposal labels.** `"Lateral Raises: threshold hit — weight 15 → 20, top reps reset to 12"` is
  hand-written English, and the quality of "nothing is applied silently" depends on those sentences
  reading well. Generated ones tend toward `Rule 3 fired: accessory.lateral-raises.weight 15→20`.
  Preserving that voice for user-authored rules is a real design problem, not a detail.
- **`SettingsView` is 545 lines of hand-typed forms.** Dynamic exercises means generating that UI
  from the program definition.
- **Trends** knows concretely about seconds versus weights versus reps.
- **History versioning.** Edit a program mid-cycle and logged history refers to a definition that no
  longer exists. Programs need versions, and `SessionLog` needs to record which one it was logged
  under, or Trends silently compares against the wrong thing.
- **Conflict resolution.** Two devices, one program edit and one logged session. The current "pick
  whichever is further along" prompt does not obviously cover that.
- **Language versioning.** Once programs are artifacts with hours invested, a semantic change to a
  block silently breaks them. Unlike today's single-program migrations (`foldPerDayHolds`), this
  means migrating *user-authored code* that cannot be fully anticipated. Version the language from
  day one, stamp it into every saved program, never mutate a block's meaning in place — deprecate
  and add.

### The genuinely novel problem

**Open**, and the one Geometry Nodes never has to solve: **geometry has no memory, but a training
program does.**

Edit the pipeline mid-cycle and the plan changes — but logged history and progression state refer to
the old plan. Does the squat's S1 base survive a transform that replaced squats with front squats?
Does a clean streak survive a deload card inserted upstream?

The existing design already points at an answer. `lastLoggedWeight(state, id, type, reps)` keys
weight memory on **slot shape** — exercise plus role plus rep scheme — not on slot identity. That is
why a heavy RDL triple and its lighter eights keep separate memories. Shape-keyed binding survives
structural edits in a way ID-keyed binding would not, because a regenerated plan produces the same
shapes.

**Leaning:** history binds to shape, so the pipeline never has to promise stable slot identities
across edits. Where a transform genuinely changes a shape, that is a real event the app should
report rather than silently orphaning state. Not settled.

---

## 9. Roadmap

Each phase is useful on its own. The order matters: attempting this as one update is the most likely
way it stalls.

### Phase 0 — Engine refactor (invisible)

Split program definition from state. The engine still hard-codes the current program, but as a data
*value*. Then make that value serialisable, then move it into the D1 row. At that point programs are
editable in principle, even by hand-editing JSON. Tests unchanged and green throughout.

### Phase 1 — The plan and the pipeline

The plan data structure, the eight transforms with constrained selections, the modifier-stack UI,
the plan inspector, exposed parameters on the pipeline. Progressions stay built-in TypeScript.

This is the milestone that delivers "make your own programs" for the structural majority of what
varies between programs — and it needs neither the block editor nor the text language.

### Phase 2 — Progressions as data

Parameterised progression types as the stdlib. Fields (per-set expressions). Dynamic Settings UI
generated from the definition. Add a second real program as the forcing function.

### Phase 3 — The language

The AST, the text syntax, parser and printer, round-trip property tests, then the block editor over
the same AST. User-authored progressions.

### Phase 4 — Later

Node canvas if branching turns out to be needed. Sharing and an asset library. The corpus expanded
past the initial five to eight.

### A note on device

A node canvas at 390px is miserable; authoring is a desktop activity, and the CSS already has a
900px breakpoint to hang that off. Blocks are considerably more touch-viable than a node graph
(Scratch Jr works on tablets), and the modifier stack is viable on a phone outright. The app becomes
**phone for training, desktop for authoring** — which is a reason to prefer the stack for v1.

---

## 10. Decision register

### Decided

- The project is an interpreter refactor first, an editor second
- The existing test suite is the acceptance criteria for the interpreter
- Three layers, three shapes: pipeline (list), rules (tree), expressions (tree)
- The **plan** is what flows through the pipeline — not the AST, not the prescription
- Selection + field + operation as the transform idiom
- Exposed parameters live at the pipeline level
- The plan inspector ships with the pipeline; it is load-bearing
- **Blocks, not nodes,** for rules
- Rules emit effects as values; they never mutate state
- Types are shapes; units are part of the type
- Fields (per-set expressions) as a first-class concept
- Parameterised progressions are the language's standard library, not an alternative to it
- Both a text editor and a block editor, creator's choice
- **Neither form may be a superset of the other** — one AST, two isomorphic projections
- The AST is canonical storage; text is generated deterministically
- Not JSON as the text surface
- Every construct must have a block form, or it does not ship

### Recommended, not yet settled

- v1 is a **modifier stack**, not a node canvas
- Total, not Turing-complete
- Forward simulation with provenance as the debugger
- Canonical formatting, always, no options
- Round-trip property tests as the isomorphism guarantee
- A corpus of published programs as the language's test suite
- Novel progressions stay TypeScript; the stdlib is the escape hatch
- Roll a block editor rather than adopt Blockly — it would fight the app's visual language hard
  (Oswald and Barlow Condensed, square corners forced globally, red on near-black), and the tree
  structure does the hard part anyway
- Lazy-load or avoid CodeMirror on bundle-size grounds

### Open

- How history and progression state bind across pipeline edits (shape-keyed is the lead)
- What happens to in-flight state when a program is edited mid-cycle
- Conflict resolution for a simultaneous program edit and session log
- Whether expressions eventually want their own inline graph editor
- Language versioning and migration policy, in detail
- Where the boundary sits between "parameterise a stdlib progression" and "write a new one"

### Rejected

- A node graph for the rules layer — control flow is a tree, and GN's own Repeat/Simulation Zones
  are the evidence
- A graph as the IR — it couples the data model to one editor and makes JSON unreadable, diffs
  meaningless, and every downstream surface topology-aware
- AST rewriting as the pipeline value — macro-expansion problems, invisible conflicts
- The day's prescription as the pipeline value — too late, too narrow
- JSON as the authoring text surface
- Turing-completeness
- Text as a superset of blocks
- Forcing GN's "main stream" pipeline metaphor past plan composition
