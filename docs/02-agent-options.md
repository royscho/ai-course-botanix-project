# 02. Task 1 options: supplier agent

## How it works today

```mermaid
flowchart LR
  U[User request] --> M[Model call]
  T["Sent with each call:<br/>instructions, tool schemas,<br/>skill descriptions, history"] --> M
  M --> B[Browser tool]
  B --> S[Page snapshot]
  S -->|added to history| M
  M --> A[Answer]
```

Every click is another model call, and each call carries the tool list plus all earlier page snapshots. So:

> total tokens ≈ number of steps × (fixed overhead + growing history) + output

That gives three levers: **less overhead, fewer steps, smaller results.** Measure which one dominates before changing anything.

---

## A1. What to do with unused tools and skills

The agent carries 90 unconnected tools and 20 skills.

### Option 1: remove them

Delete the files, or turn tools off with Eve's `disableTool()`. Trim the browser tools the same way.

- **Example:** for the centella order, the model no longer sees `search_flights` or `create_budget`.
- **Pros:** lowest overhead, fewer wrong choices, simple to explain.
- **Cons:** if Botanix connects email later, someone must restore those tools.
- **Effort:** low. **Tokens:** large saving expected. **Accuracy:** likely better.
- **Choose it when** the tools truly do nothing, as here.
- **Jona may ask:** "How did you know they were safe to remove?"

### Option 2: defer them

Mark tools `deferred: true`. They leave the main list, and the model finds them with Eve's search tool when needed.

- **Example:** centella uses the site tools directly. A travel request would first search for a travel tool.
- **Pros:** nothing is lost, and it scales to many tools.
- **Cons:** an extra step when a tool is needed, and dead tools can still be found.
- **Effort:** low to medium. **Tokens:** large saving, slightly less than removal. **Accuracy:** depends on finding the right tool.
- **Choose it when** the tools work but are rarely used.
- **Jona may ask:** "What happens if search finds the wrong tool?"

### Option 3: specialist subagent

The main agent hands supplier requests to a child agent with its own short instructions and tools.

- **Example:** the main agent passes on "2 kg dry centella, France" and gets back only the final quote.
- **Pros:** page content stays out of the main conversation; clear separation.
- **Cons:** extra model calls, details can be lost in the handoff, harder to debug. The main agent still carries its own tools.
- **Effort:** medium. **Tokens:** medium saving unless the main agent is trimmed too. **Accuracy:** depends on the handoff.
- **Choose it when** one assistant really has several different jobs.
- **Jona may ask:** "Why do you need two agents for one job?"

| | Remove | Defer | Subagent |
|---|---|---|---|
| Overhead | Lowest | Low | Medium |
| Keeps all features | No | Yes | Yes |
| Complexity | Low | Medium | High |

**Suggested default:** remove the dead tools and keep `read_table`, because they can't do anything today.

**We chose ___ because ___**

---

## A2. How the agent reads the site

### Option 1: better instructions and a filtered URL

Keep the browser, but tell the agent where the site is and to open filtered pages directly.

- **Example:** open the centella page with `?form=Dry&origin=France` and read it once.
- **Pros:** little or no new code; still uses the site like a person would.
- **Cons:** the model must still read the page correctly, and may ignore the instructions.
- **Effort:** low. **Tokens:** large saving from fewer steps. **Accuracy:** better, but not guaranteed.
- **Choose it when** you want the quickest improvement, or must stay in the browser.
- **Jona may ask:** "What if the model ignores the instructions?"

### Option 2: a narrow tool that returns compact offers

A tool takes plant, form and origin, reads the same public page, and returns a short validated list.

- **Example:** three lines of supplier, price, unit and stock replace a full page snapshot.
- **Pros:** very few tokens, consistent results, easy to test without a model.
- **Cons:** it breaks if the page layout changes, so it must fail loudly.
- **Effort:** medium. **Tokens:** likely the largest saving. **Accuracy:** high if the output is validated.
- **Choose it when** the same kind of page is read every day, as Botanix does.
- **Jona may ask:** "The catalog has no API. Isn't this cheating?" Our answer: it reads only the page any visitor sees.

### Option 3: keep clicking, with smaller snapshots

Keep the UI flow, but limit how much of each page is returned.

- **Example:** the snapshot covers only the offers section, without the header and footer.
- **Pros:** closest to the original; works on sites that need real interaction.
- **Cons:** still many steps, and trimming may hide something important.
- **Effort:** low to medium. **Tokens:** medium saving. **Accuracy:** little change.
- **Choose it when** the site can only be used by interacting with it.
- **Jona may ask:** "How do you know you didn't cut out needed data?"

| | Instructions + URL | Narrow tool | Smaller snapshots |
|---|---|---|---|
| Steps per request | Few | Fewest | Many |
| Testable without a model | No | Yes | No |
| Breaks on layout change | Less likely | Yes, must be detected | Less likely |

**Suggested default:** the narrow tool, if Jona confirms that reading the public HTML is allowed. Otherwise option 1.

> **Boundary:** the agent must not import `supplier-site/catalog.mjs` or read its data files. The real catalog has no API, so that would be cheating. Only tests may use it, to compute expected answers.

**We chose ___ because ___**

---

## A3. Who calculates the price

### Option 1: the model

The model reads the offers and works out the split and total itself.

- **Example:** it must convert $10 per 500 g into $20/kg and apply 4% off.
- **Pros:** no code.
- **Cons:** arithmetic can be wrong in a way that looks right.
- **Effort:** none. **Tokens:** more reasoning output. **Accuracy:** least predictable.
- **Choose it when** a rough estimate is enough.
- **Jona may ask:** "How often does it get the sum wrong?"

### Option 2: a calculator in code

The model extracts the request, and code converts units, respects stock, applies discounts and finds the cheapest split.

- **Example:** offers and 2,000 g go in; 1,500 g + 500 g and 2,385 cents come out.
- **Pros:** same input always gives the same answer; every rule has a test.
- **Cons:** we must copy the site's discount rule and notice if it changes.
- **Effort:** low to medium. **Tokens:** lowest. **Accuracy:** highest, given correct input.
- **Choose it when** the rules are clear and mistakes cost money.
- **Jona may ask:** "How do you know your formula matches the site?"

**Inside this option:** cheapest rate first is simple and correct on today's catalog. Trying all splits in 100 g steps stays correct if prices change, and is still fast at this size.

### Option 3: the site's quote builder

The agent clicks +100 g until the quote is complete and reads the total.

- **Example:** 15 clicks for Juniper & Row, then 5 for Stone Mill.
- **Pros:** the price comes from the site itself.
- **Cons:** about 20 steps, and the agent must still decide the split.
- **Effort:** none. **Tokens:** high. **Accuracy:** right total for the chosen split, which may not be the cheapest.
- **Choose it when** you need to double-check a final quote.
- **Jona may ask:** "Who decided how much to take from each supplier?"

| | Model | Code | Quote builder |
|---|---|---|---|
| Repeatable | No | Yes | Yes |
| Finds the best split | Maybe | Yes | No |
| Tokens | Medium | Low | High |

**Suggested default:** code, with a few results compared to the site's quote builder in tests.

**We chose ___ because ___**

---

## A4. Which model and how much reasoning

### Option 1: keep the current model at `high`

- **Example:** the model thinks at length even to open the centella page.
- **Pros:** a fair before-and-after comparison, with only our design changed.
- **Cons:** pays for reasoning that code may have made unnecessary.
- **Effort:** none. **Tokens:** highest output. **Accuracy:** the safe starting point.
- **Choose it when** measuring the other changes.
- **Jona may ask:** "Is high reasoning still needed?"

### Option 2: same model, lower reasoning

- **Example:** with code doing the price, the model only has to understand "2kg dry centella from france".
- **Pros:** one setting to change; usually faster and cheaper.
- **Cons:** may misread unclear requests.
- **Effort:** low. **Tokens:** lower output. **Accuracy:** must be re-tested.
- **Choose it when** the hard work has moved into code.
- **Jona may ask:** "Which tests got worse?"

### Option 3: a smaller model

- **Example:** a cheaper model extracts plant, form, origin and amount.
- **Pros:** lower price per token.
- **Cons:** may choose tools badly, and **doesn't reduce the token count by itself**.
- **Effort:** medium. **Tokens:** similar. **Accuracy:** biggest risk.
- **Choose it when** accuracy is proven and money is the main concern.
- **Jona may ask:** "Did you reduce tokens, or only their price?"

| | Keep `high` | Lower reasoning | Smaller model |
|---|---|---|---|
| Fair comparison | Yes | One variable | Harder |
| Saves tokens | No | Yes | Not by itself |
| Risk | Low | Medium | High |

**Suggested default:** keep it while making the other changes, then try lower reasoning and accept it only if all tests still pass.

**We chose ___ because ___**

---

## A5. How we prove it works

### Option 1: `eve eval`

Eve's built-in test runner sends real requests to the agent and checks the answers. `--repeat` runs each case several times.

- **Example:** send the centella request 5 times, then check the suppliers, grams, $23.85 and token use.
- **Pros:** tests the whole agent; repeats, reports and exit codes are built in.
- **Cons:** we must learn it. The supplier site and the browser settings from `scripts/dev.mjs` must also be available to it.
- **Effort:** medium. **Tokens:** each run costs real tokens. **Accuracy:** gives the percentage we need.
- **Choose it when** you use Eve, as we do.
- **Jona may ask:** "How many times did you run it?"

### Option 2: our own script

A script calls the agent, reads the answers and writes a table.

- **Example:** a loop writes one CSV row per centella run.
- **Pros:** full control over the report.
- **Cons:** we rebuild what Eve already has, and it can have its own bugs.
- **Effort:** medium to high. **Tokens:** same as option 1. **Accuracy:** only as good as the script.
- **Choose it when** Eve can't report something we need.
- **Jona may ask:** "Who tested your test script?"

### Option 3: an LLM judge

Another model reads each answer and decides whether it's right.

- **Example:** "Does this reply recommend the cheapest centella deal?"
- **Pros:** handles free text and tone.
- **Cons:** can be wrong, costs tokens, and isn't needed when the answer is an exact number.
- **Effort:** low. **Tokens:** extra. **Accuracy:** less reliable than exact checks.
- **Choose it when** there is no single correct answer.
- **Jona may ask:** "Who checks the judge?"

| | `eve eval` | Own script | LLM judge |
|---|---|---|---|
| Exact checks | Yes | Yes | No |
| Built-in repeats | Yes | No | Through `eve eval` |
| Best for | The whole agent | Custom reports | Clarity and tone |

**Suggested default:** `eve eval` with exact checks and a token limit, plus ordinary unit tests for the parser and calculator.

**We chose ___ because ___**

---

## Order of work

Change one thing at a time and record each result, so we can say what helped:

1. Baseline
2. Less overhead (A1)
3. Fewer and smaller page reads (A2)
4. Calculation (A3)
5. Reasoning (A4)

| Version | Correct / runs | Median tokens | Worst tokens | Steps | Seconds |
|---|---|---|---|---|---|
| Baseline | | | | | |
| + A1 | | | | | |
| + A2 | | | | | |
| + A3 | | | | | |
| + A4 | | | | | |
