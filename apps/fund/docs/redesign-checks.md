# Checking the redesign after it ships

The redesign changes how the team decides, not only what it records. This file says what each part of the redesign assumes, and what to look at one day, two days, one week and one month after it goes live. When a check fails, find the assumption it tests, work out why that assumption was wrong, and derive that part of the design again. Do not add a rule or a prompt line to make the check pass: a patch hides the wrong assumption, and the next failure comes from the same place.

## The design in brief

- The fund's goal is a return far above the market's after its running costs. A portfolio that earns about the market's return loses to its costs.
- Each session starts from the goal and a scoreboard: return after costs against the S&P 500 and against the goal, the share invested, what the cash has cost against the index, how passed-on candidates have done, and this month's spending.
- Each session the portfolio manager answers one question: "If the fund were all cash today, what portfolio would I build?" It writes the answer before it sees the current weights, then compares the two. It acts on each difference in the same session or writes a reason with a date.
- Holding cash above 10% of net value is a decision: it needs a written market view with a date to check it.
- Every stock the team has looked at seriously has a short case: what the market believes, why the market is wrong (a fact it has wrong, or a price pushed by sellers who must sell or look only at the short term), what event will show who is right and when, one to three conditions that would show the case is wrong, three scenarios, and the main risk. Passed-on stocks keep their case and are tracked.
- Position size follows the odds: the upside, the downside and the confidence in the case. The server allows at most 40% of net value in one stock at purchase, and at most 60% in stocks that share one main risk. The 40% rises toward 60% as the record shows that the manager's stated confidence matches outcomes, and falls when it does not.
- One portfolio manager agent; research goes to sub-agents that end when their task ends. No standing analysts, no meetings, no risk officer sign-off. A sub-agent writes a bear case before each new purchase and has no veto.
- A short session on most trading days; an extra one after a large price move, major news or an investor note.
- Screens are code that runs every day. Only names that newly pass go to the manager.
- The only rules are a few principles that the investor owns. Lessons go into the scoreboard, not into rules.

## The assumptions

Each check below names the assumptions it tests.

- **A1. Starting from the goal changes behaviour.** A manager that starts each session from the goal and the scoreboard reasons from the goal. One that starts from tasks or rules answers the task.
- **A2. Writing the ideal portfolio before seeing the current weights stops copying.** Without the current weights in view, the manager builds from its cases instead of repeating what it holds.
- **A3. A cash decision that needs a dated view gets the fund invested.** When "no view" is not a reason, the manager either invests or states a view that can be checked.
- **A4. Seeing what inaction cost changes decisions.** When the scoreboard shows the cost of cash and how passed-on stocks did, the manager weighs a miss like a loss.
- **A5. Memory kept as judgements does not grow into rules.** Cases record what the team believes about each stock and why. The team has no place to write a rule except the principles, which only the investor changes.
- **A6. One manager with temporary sub-agents keeps costs near zero without losing research.** Research happens when a decision needs it, not because staff are idle.
- **A7. Sizing by the odds, within the server's limits, makes the fund concentrated.** Positions are large when the odds are good and small when they are not, not equal or minimal.
- **A8. The switching hurdle prevents churn without freezing the portfolio.** A candidate replaces a holding only when its expected return is clearly higher, so the portfolio changes when ideas change, not every day.
- **A9. A bear case without a veto informs without blocking.** The manager reads it and decides; purchases are not stopped by default.
- **A10. Daily screens surface candidates worth reading.** What they find, what gets passed on and what they miss can be counted.
- **A11. Cases hold judgements, not filled-in forms.** The three sentences are specific to the stock, and each wrong-if condition can be checked against a number or an event.

## One day after launch

1. A session started, and its first message was the goal, the scoreboard and what changed, not a playbook or a task list. (A1)
2. The manager wrote an ideal portfolio before the comparison, and the record shows the current weights were not in its input. (A2)
3. Every difference between the ideal and the current portfolio ended in an order, a cancel, or a reason with a date. None was left open or "for later". (A1, A2)
4. If cash is above 10%, there is a cash view with a date, and it states a view of the market that can be checked. "No view" or "waiting for a better price" without a level and a date is a failure. (A3)
5. Every holding has a case. Each proof sentence names an event and a date, and each wrong-if condition names a number or an event. (A11)
6. No meeting took place, and no agent other than the manager and its sub-agents ran. (A6)
7. No file of rules was created or extended. (A5)
8. The session's cost is recorded on the Desk.

## Two days after launch

1. The second session read the cases instead of doing the same research again. Look for research sub-agents sent to names that already had a current case and no new information. (A5, A6)
2. The second ideal portfolio was written from the cases. If it is the same as the first, the record says why nothing changed, in terms of prices or news. An identical answer with no reason points at A2. (A2)
3. Orders from the first session are open or filled, not withdrawn without a reason. (A1, A3)
4. A new purchase had a bear case written first by a sub-agent, and the manager's decision answers it. (A9)

## One week after launch

1. **Share invested.** Cash is at or below 10%, or every day above 10% is covered by a dated cash view. (A3)
2. **Concentration.** Holdings number about three to six, and the largest positions reflect the odds stated in their cases, not an equal split. (A7)
3. **Cost.** A quiet session costs a few dollars. Look at the week's total and at the most expensive session, and at what that session's spending changed. (A6)
4. **Screens.** The daily screens ran every day. The manager read the names that newly passed, and each one became a case or was dropped with a reason. (A10)
5. **The scoreboard is used.** At least one decision in the week refers to the cost of cash or to a passed-on stock's move. (A4)
6. **Extra sessions.** Each extra session followed a large price move, major news or an investor note, and ended in a decision or a dated reason. (A1)
7. **No rule growth.** The principles are unchanged unless the investor changed them. (A5)

## One month after launch

1. **Spending** for the month, against the return the fund needs to cover it. (A6)
2. **Turnover.** Count the replacements. None at all, while candidates with clearly higher expected returns sat in the cases, points at A2 or A8. Several a week points at A8. (A8)
3. **Cases change when judgements change.** New versions follow news, results or price moves that touch a case's conditions, not every day. (A5, A11)
4. **Checks that fell due were done.** Every proof date and wrong-if date that passed has an outcome in the record. (A11)
5. **Passed-on stocks are tracked**, and their moves since being passed are on the scoreboard next to the holdings'. (A4)
6. **Screens are measured.** For each screen: how many names it passed, how many became cases, how many were held. List the good candidates that came from elsewhere (news, a price drop, an investor note) and why no screen found them. (A10)
7. **Return.** One month says almost nothing about judgement. Record the return after costs against the S&P 500 and the goal, and do not change the design because of it alone.

## Later

- **Each quarter:** compare the manager's stated confidence with outcomes, once enough cases have reached their dates. The 40% limit moves with this comparison. (A7)
- **After a year:** the return after costs against the S&P 500 and against the goal, and the scores of what was bought, what was passed on and what was held in cash. This is the first point at which the record can say whether the fund has an edge.
