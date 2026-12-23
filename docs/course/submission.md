# Group 14 — Software Project Training (CST 2026)

The instructor's final announcement supersedes earlier examples for deadlines, presentation staffing, archive naming and delivery. Times are China Standard Time (UTC+8).

## December 24, 2026 · 13:45 — classroom introduction

One member presents the PPT in English. Suggested speaker: ISLAM MD NAHIDUL, subject to team confirmation. The announcement does not specify a duration. Keep a short introduction ready and a working live example available if requested.

| Slide | What to show | What to explain |
|---|---|---|
| 1 | NUIST Pickleball Club, Group 14, four members | Who the platform serves |
| 2 | A student arranging a match | Why agreement, reliable scores and fair rankings matter |
| 3 | Player, assigned referee, supervisor | Who can approve, score and administer |
| 4 | Real phone screenshots | Create a challenge, collect approvals and start play |
| 5 | Scoreboard and ranking | Record a result and distinguish tournament results from season ratings |
| 6 | Supervisor tournament and notices screens | How the club organizes an event |
| 7 | Three-tier diagram and selected database relationships | Trace one authenticated request from React through Pages Functions to D1 |
| 8 | Verified test evidence and a real issue | Explain the problem, fix and retest; identify pending work |
| 9 | Contributions, deployment and next steps | Credit actual work and label planned features clearly |

**Suggested opening:** “Good afternoon. We are Group 14. Our project is NUIST Pickleball Club. Before a match can count toward a ranking, the players need to agree on the teams and who will referee. Our platform brings those decisions, the score and the season standings together. I’ll show you how a match moves from an invitation to a recorded result.”

## December 26, 2026 · 16:00 — final email deadline

Only the team leader submits. Send one email with one ZIP. Include all four full names and student IDs on the **cover page** of the final course report and in the email. The leader keeps the roster and draft in `private/leader.md` locally.

**Project title:** NUIST Pickleball Club  
**Group:** 14  
**GitHub:** https://github.com/Developits/Nuist-Pickleball-Club

**To:** 3215617461@qq.com  
**Subject:** `[SPT2026] Group14 - Final Submission`

### Archive checklist

The instruction says `GroupXX_TXX.zip`; the example uses `Group01_project_name.zip`. For the custom topic, use `Group14_NUIST_Pickleball_Club.zip` following the example unless the instructor assigns a topic code. Group 14 does not imply topic T14.

- [ ] `SRS.pdf`: overview, scope, roles, numbered testable functional and non-functional requirements, use case diagram with at least three cases, glossary.
- [ ] `System-Design-Report.pdf`: three tiers, ER diagram, enforced keys, normalization review, endpoint table with method/path/role/parameters/response/errors, at least 12 protected endpoints, five or more wireframes and navigation.
- [ ] `Test-Report.pdf`: environment and revision, plan, at least 15 functional cases across both roles, steps, expected and actual outcomes, Pass/Fail, at least five unit results, valid and invalid API checks, severity, fix status and regression evidence.
- [ ] `Presentation.pptx`: update the classroom slides with final screenshots, test results, challenges, solutions and actual contributions.
- [ ] `Final-Course-Report.pdf`: roster on cover, introduction, requirements, design, development, results, limitations, contributions, references and the full GitHub URL. Include the source code as an appendix with file paths and readable listings. Include the matching runnable source tree in the ZIP as well.
- [ ] `Source/`: README, setup, synthetic local supervisor credentials, feature list, citations, lockfile, configuration templates, migrations, `database/schema.sql`, tests and complete source. Preserve `src/` and `functions/` and document their frontend/backend mapping so setup works. Exclude secrets, personal database exports, `.git/`, `.wrangler/`, `node_modules/` and build output.
- [ ] Extract the archive into a clean directory. Open all documents, check appendix and cover, test setup, verify repository access and confirm the email accepts the attachment size. Keep roster-bearing files and the submission archive out of public Git history unless everyone authorizes publication.

Keep the final report and ZIP in `docs/course/private/` on the leader's machine.
