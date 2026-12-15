# Email graph (step 2.3)

## Things (nodes)

| Thing | Example | Found by |
|---|---|---|
| Email | MSG-065 | code |
| Person | Steph | code from the address; model when only named in the text |
| Organization, with a role: supplier, customer, courier, Botanix | Selssen | code from the address; model for the role and for names without an address (Shannel) |
| Product: a plant and its form | lemon balm seeds, fresh lemon balm | model, from the plant names in the text |
| Project | Centella for Shannel | model |
| Event, with a type and a date | late delivery to Brindleworks | model |
| Reference | PU-317, S-101 | code |

Event types: late delivery, no stock, packaging, uneven quality, billing, no reply, delivery, pickup, pickup change, other.
An event is a complaint when a customer reports it as a problem.

If many events end up as "other", a type is missing. The model reads each email without seeing the test questions.

## Connections (relations)

| Connection | Extra details | Needed by |
|---|---|---|
| Person works for Organization | | Q9 |
| Person emailed Person | | Q9 |
| Person runs Project | | Q1 |
| Project is for Organization | | Q1, Q6 |
| Project delivers Product | amount, date, certainty | Q6 |
| Organization supplies Product | amount, how often | Q4, Q7, Q9 |
| Organization is the only supplier of Product | | Q4 |
| Organization buys Product | amount, how often | Q4, Q7 |
| Product grows into Product | yield | Q4, Q7 |
| Event is about Product or Organization | | Q2, Q3, Q5, Q8, Q10 |
| Event involves Person | | Q2 |
| Event has Reference | | Q2 |
| Event caused by Event | only when an email says so | Q10 |
| Email answers Email | | Q2 |
| Email mentions Organization or Reference | | Q2 |
| Event reported by Organization | complaints only: the sender | Q3, Q5, Q8 |
| Product is a form of Product | lemon balm seeds, lemon balm | Q8 |

Every connection keeps its email, the date and the exact quote.
Certainty is one of: stated, goal, estimate.

## Connecting separate conversations

Conversations connect only through a shared thing: the same organization, person, project or reference.
Emails in one conversation share its references, so MSG-070 belongs to PU-317 although it doesn't name it.
Similar dates or the same plant alone are not a connection.

## Walking each question

| Question | Walk |
|---|---|
| Q1 | Shannel <- is for - Centella project <- runs - Steph |
| Q2 | Alder House <- about - late sage delivery; Alder House <- about - pickup - has -> PU-317 <- has - pickup change (agreed by Michael), van left at noon |
| Q3 | Complaints -> count by event type |
| Q4 | Selssen - only supplier of -> lemon balm seeds - grows into -> fresh lemon balm <- buys 4 kg a month - Buyfon |
| Q5 | Events of type no stock -> product and customer |
| Q6 | Shannel <- is for - Centella project - delivers -> Centella, 20 April (stated), 5 kg (goal) |
| Q7 | As Q4, with amounts: 600 seeds x 1 kg per 100 seeds (estimate) - 4 kg |
| Q8 | Lemon balm <- about - complaints |
| Q9 | Michael - emailed - people outside Botanix - works for -> organizations |
| Q10 | Brindleworks <- about - late peppermint delivery - caused by -> nothing found |

## What the graph does not decide

No email says why the sage was late. The graph stores what each email says; the answering agent draws the conclusion and marks it as its own.
