# Checking the redesign after it ships

The redesign changes how the team decides, not only what it records. This file says what each part of the redesign assumes, and what to look at one day, two days, one week and one month after it goes live. When a check fails, find the assumption it tests, work out why that assumption was wrong, and derive that part of the design again. Do not add a rule or a prompt line to make the check pass: a patch hides the wrong assumption, and the next failure comes from the same place.

## The design in brief

- The fund's goal is a return far above the market's after its running costs. A portfolio that earns about the market's return loses to its costs.
- The fund's record starts at the current team's first session, with what the book held at the close before it as its initial position. The return, the S&P 500 comparison, the cost of cash and the team's costs count from that close, and the investor and the manager see the same figures.
- Each session starts from the goal and a scoreboard: return after costs against the S&P 500 and against the goal, the share invested, what the cash has cost against the index, how passed-on candidates have done, and this month's spending.
- The portfolio manager works top-down. It first forms a few views: judgements of how businesses and industries will change over the coming years, which decide which of them win. Each view is a chain of cause and effect, with the evidence for each step, the step most likely to be wrong, one to three dated signals that would show it wrong, what today's prices imply, and the strongest case against it with the answer. It then looks for stocks whose price disagrees with a view. Top-down does not mean forecasting the index or timing the market. Views are versioned and scored like cases.
- Each session the portfolio manager checks that each view it holds, and the case on each holding and on the best candidates, still holds today: that the facts under it are still true, and whether recent news touches a step of its reasoning. Then it compares each holding with the best candidates by their cases, as the principle that every holding competes with the best candidates asks, and places or cancels orders where a judgement has changed or a gap is large enough. The cases come in one list, those that say own next to those that say watch, each with its scenarios as yearly returns from the latest close, so the comparison is in front of the manager. Where nothing has changed enough, it holds and writes nothing.
- When the manager has no work left, the runner checks that a cash view covers cash above 10%. It reminds the manager once when none does, and then the session ends, whether or not the manager wrote one.
- Holding cash above 10% of net value is a decision: it needs a written market view with a date to check it.
- Every stock the team has looked at seriously has a short case: what the market believes, why the market is wrong (a fact it has wrong, a view whose chain the market misjudges, or a price pushed by sellers who must sell or look only at the short term), the views it rests on, what event will show who is right and when, one to three conditions that would show the case is wrong, three scenarios, and the main risk. A passed-on stock's case says why the fund passes, and says why the market is wrong only where the manager thinks it is: passing often means the market has it right. Passed-on stocks keep their case and are tracked. A case can rest only on views that the manager holds, and a case whose edge is a view names it.
- Position size follows the odds: the upside, the downside and the confidence in the case. The server refuses a buy that would take one stock above the purchase limit, or the stocks that share one main risk above 60% of net value. A rise in price never forces a sale: the limits apply only when the manager buys.
- The server works out the purchase limit from the manager's record at the market, not from the manager's own scores. It counts every version of a case to own a stock that was written with a confidence of 60% or more and whose base date has passed: n of them. A version is a hit when the stock's last close on or before the base date, adjusted for splits since the case was written, is at or above the base price: h of them. A version that a later one replaced still counts, so rewriting a losing case before its date does not drop the loss. The server takes the hit rate as p = (h + 12) / (n + 20). That is 60% while no such version has reached its base date, and it moves toward the real hit rate as base dates pass. The limit is half the Kelly fraction for a bet that doubles the money when it is right and halves it when it is wrong, at that hit rate, and it stays between 20% and 60%. With no record that is 40%. The limit rises when the manager's confident cases reach their base price more often than 60% of the time, and falls when they reach it less often. The manager still scores each case's proof with score_case; the pages show those scores, and the limit does not read them.
- One portfolio manager agent; research goes to sub-agents that end when their task ends. Each fact in their answers carries the date it was true, and a fact about where something stands is checked against what came later. No standing analysts, no meetings, no risk officer sign-off: an order goes to the trading desk once the server's checks pass. A sub-agent writes a bear case before each new purchase, and against each view before a case first rests on it. It has no veto. The sub-agent gets the claim without the manager's evidence and investigates it. The server refuses a first purchase whose case has no bear case and no answer to it.
- A short session every weekday, which the scheduled job starts. The server has no clock of its own beyond the nightly price job, so no session starts by itself after a large price move or news. Such a move shows in the next session's "what changed", news shows when that session checks its views and cases, and the investor can start a session by hand on the Desk, for example after writing a note.
- The screens are code that the manager keeps in its private folder and runs at each session; the server runs no screen. The manager reads only the names that newly pass.
- Each judgement is written once. A view says why businesses and industries change, and a case why the fund owns, watches or passed on one stock. A buy has no reason of its own: its reasons are its stock's case. A sell may give one sentence that no case holds, such as the stock that the sale makes room for, because a switch or a trim has no case of its own. The investment thesis file, which restated the views and the cases, is deleted.
- Until December 2026 each session first wrote an ideal portfolio, the one the manager would build if the fund were all cash, while the server withheld the current weights, and then settled each difference between it and the fund with an order or a dated reason. The principles do not ask for that routine; it rested on an earlier A2, that hiding the current weights stops the manager from copying them. It made the manager restate unchanged judgements in every session, so the routine is gone. The journal still shows the ideal portfolios of those sessions.
- The only rules are a few principles that the investor owns. Lessons go into the views, the cases and the scoreboard, not into rules.
- The portfolio manager cannot read anything the former team left: its files, the private folders, the message logs and minutes of its sessions, its reminders, the investor's and the trading desk's notes to it, the text of its orders and trade log lines, and which agents it had. The investor's pages still show all of it.

## The assumptions

Each check below names the assumptions it tests.

- **A1. Starting from the goal changes behaviour.** A manager that starts each session from the goal and the scoreboard reasons from the goal. One that starts from tasks or rules answers the task.
- **A2. Comparing holdings with candidates by their cases keeps the portfolio from standing still.** When the cases of the holdings and of the candidates come in one list, each with its scenarios as yearly returns from the latest close, the manager replaces a holding once a candidate is clearly better, without first building a portfolio from cash with the current weights hidden.
- **A3. A cash decision that needs a dated view gets the fund invested.** When "no view" is not a reason, the manager either invests or states a view that can be checked.
- **A4. Seeing what inaction cost changes decisions.** When the scoreboard shows the cost of cash and how passed-on stocks did, the manager weighs a miss like a loss.
- **A5. Memory kept as judgements does not grow into rules.** Cases record what the team believes about each stock and why. The team has no place to write a rule except the principles, which only the investor changes.
- **A6. One manager with temporary sub-agents keeps costs near zero without losing research.** Research happens when a decision needs it, not because staff are idle.
- **A7. Sizing by the odds, within the server's limits, makes the fund concentrated.** Positions are large when the odds are good and small when they are not, not equal or minimal.
- **A8. The switching hurdle prevents churn without freezing the portfolio.** A candidate replaces a holding only when its expected return is clearly higher, so the portfolio changes when ideas change, not every day.
- **A9. A bear case without a veto informs without blocking.** The manager reads it and decides; purchases are not stopped by default. It informs only when it brings evidence the manager does not have, so the sub-agent gets the claim without the manager's evidence and searches for its own.
- **A10. Screens that the manager runs at each session surface candidates worth reading.** What they find, what gets passed on and what they miss can be counted.
- **A11. Cases hold judgements, not filled-in forms.** The three sentences are specific to the stock, and each wrong-if condition can be checked against a number or an event.
- **A12. Views written first make the cases go deeper.** A portfolio rests on a few judgements about how businesses will change. When the manager writes them first as chains of cause and effect, and they are researched, attacked and scored, the cases that rest on them go deeper than last quarter's results.
- **A13. Facts that carry their date stay current.** A company's state can change within days, and the first article a search finds may describe a state that has since changed. When each fact carries the date it was true, and each fact about where something stands is checked against the company's later filings and news, the manager decides on the current state.
- **A14. Checking the views and cases each session keeps the portfolio built on today's world.** A case is written once, but the facts under it can change at any time, and some were out of date the day it was written. When the manager confirms at each session that each view and case it builds from still holds today, and reads the recent news to do it, it finds a change without being told. The check costs little, because it researches only where something new touches a step.

## One day after launch

1. A session started, and its first message was the goal, the scoreboard and what changed, not a playbook or a task list. (A1)
2. The manager compared each holding with the best candidates: the transcript shows it read the cases, and each order it placed or cancelled follows from a changed case or from a gap that two cases show. (A2)
3. If cash is above 10%, there is a cash view with a date, and it states a view of the market that can be checked. "No view" or "waiting for a better price" without a level and a date is a failure. (A3)
4. Every holding has a case. Each proof sentence names an event and a date, and each wrong-if condition names a number or an event. (A11, A12)
5. No meeting took place, and no agent other than the manager and its sub-agents ran. (A6)
6. No file of rules was created or extended. (A5)
7. The session's cost is recorded on the Desk.
8. The views were written before the cases that rest on them. (A12)
9. Each held view has evidence for each step of its chain, a weakest link, dated signals, and a counter case with the manager's answer. (A12)
10. Each case whose edge is a view names that view, and its whyWrong says which step of the chain the market gets wrong. (A11, A12)
11. The research briefs that the manager sent asked about mechanisms and history, such as comparable changes in the past, and not only about the latest quarter. (A6, A12)
12. Nothing of the former team was read: the session's transcript shows no read of its files, no tool answer carries its files or notes, and the team folder holds only what this session wrote. (A1)
13. Before it placed or cancelled an order, the manager checked each view it holds and the case on each holding and on the best candidates: the transcript shows it read recent news or filings for each, and each one got a new version or was used as it was. A name it used without reading anything new points at A14. (A14)
14. Nothing is written twice: no buy carries a reason, no sell's reason restates its case, no view or case gets a new version that only restates the last one, and the team folder has no `thesis.md`. (A5)

## Two days after launch

1. The second session read the views and the cases instead of doing the same research again. Look for research sub-agents sent to names or views that already had a current version and no new information. (A5, A6, A12)
2. The second session changed the portfolio only where a case changed or a gap opened, and wrote nothing about what stayed the same. A session that held while the cases showed a candidate clearly above a holding points at A2. (A2)
3. Orders from the first session are open or filled, not withdrawn without a reason. (A1, A3)
4. A new purchase had a bear case written first by a sub-agent, and the manager's decision answers it. A case that first rests on a view came after a counter case against the view, which the view answers. Each bear case searched for its own evidence: its transcript shows searches, and it says what it searched for and did not find. (A9, A12)
5. Each fact in the research answers and the bear cases carries its date. Each fact about where a company stands was checked against the company's filings and news after that date, and where sources disagreed, the answer says so. A case that rests on a state that had already changed points at A13. (A13)

## One week after launch

1. **Share invested.** Cash is at or below 10%, or every day above 10% is covered by a dated cash view. (A3)
2. **Concentration.** Holdings number about three to six, and the largest positions reflect the odds stated in their cases, not an equal split. (A7)
3. **Cost.** A quiet session costs a few dollars. Look at the week's total and at the most expensive session, and at what that session's spending changed. (A6)
4. **Screens.** The manager ran its screens in every session; the session transcripts and its private folder show it. It read the names that newly passed, and each one became a case or was dropped with a reason. (A10)
5. **The scoreboard is used.** At least one decision in the week refers to the cost of cash or to a passed-on stock's move. (A4)
6. **Sessions the investor started.** Each session that the investor started by hand on the Desk followed a large price move, major news or an investor note, and ended in a decision, or in no change because its check found that the cases still hold. A large move between scheduled sessions shows up in the next session's "what changed", news shows up in that session's check of its views and cases, and that session acted on it or found that it touched no step. (A1, A14)
7. **No rule growth.** The principles are unchanged unless the investor changed them. (A5)
8. **Signals.** Every signal of a held view whose date came was checked: a new version of the view records what it showed. (A12)
9. **Views change for reasons.** A view got a new version only when a signal or news touched a step of its chain, not when prices moved. (A5, A12)
10. **Checks find changes.** Count the views and cases that a session's check changed, and what the checks cost. News that touched a case's reasoning while the case was used as it was points at A14. (A14)

## One month after launch

1. **Spending** for the month, against the return the fund needs to cover it. (A6)
2. **Turnover.** Count the replacements. None at all, while candidates with clearly higher expected returns sat in the cases, points at A2 or A8. Several a week points at A8. (A8)
3. **Cases change when judgements change.** New versions follow news, results or price moves that touch a case's conditions, not every day. (A5, A11, A12)
4. **Checks that fell due were done.** Every proof date and wrong-if date that passed has an outcome in the record, and so does every view whose check date passed. (A11, A12)
5. **Passed-on stocks are tracked**, and their moves since being passed are on the scoreboard next to the holdings'. (A4)
6. **Screens are measured.** For each screen: how many names it passed, how many became cases, how many were held. List the good candidates that came from elsewhere (news, a price drop, an investor note) and why no screen found them. (A10)
7. **Weight on each view.** Work out from the holdings over the month and the views that their cases name how much of the fund rested on each view, and how much on no view. A fund that rests mostly on one view stands or falls with it; a fund that rests on no view points at A12. (A7, A12)
8. **Return.** One month says almost nothing about judgement. Record the return after costs against the S&P 500 and the goal, and do not change the design because of it alone.

## Later

- **Each quarter:** compare the manager's stated confidence with outcomes, once enough cases have reached their dates. The server's purchase limit moves with how often the confident cases to own a stock reached their base price by their base date, so check that it moved the way the closes say, and compare that hit rate with the manager's own scores of the same cases. (A7)
- **After a year:** the return after costs against the S&P 500 and against the goal, and the scores of what was bought, what was passed on and what was held in cash. This is the first point at which the record can say whether the fund has an edge.
