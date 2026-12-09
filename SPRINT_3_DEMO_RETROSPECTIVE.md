# RePlate Sprint 3 Demo and Retrospective

**Presentation date:** December 9, 2026  
**Sprint result:** 16 of 16 planned stories completed; 70 of 70 planned story points completed.

## Sprint goal

Finish the stories carried over from Sprint 2 and deliver the Sprint 3 quality stories: delivery communication and routing, food-request updates, donation confirmation, and accessibility, privacy, security, and error handling.

## Demo links

- **Repository:** [paceuniversity/cs491fall26team7](https://github.com/paceuniversity/cs491fall26team7)
- **Demo video:** [RePlate Demo]()
- **GitHub Insights:** [Contributors](https://github.com/paceuniversity/cs491fall26team7/graphs/contributors) | [Activity](https://github.com/paceuniversity/cs491fall26team7/activity)

## Stories planned versus implemented

- **Planned points:** 70 points
- **Completed points:** 70 points

### Completed — 16 stories, 70 points

- **US07 — 3 points:** View Food Details.
- **US11 — 5 points:** Accessible Communication Prompts.
- **US17 — 3 points:** Donation Confirmation.
- **US21 — 5 points:** Optimized Delivery Route.
- **US22 — 3 points:** Update Delivery Status.
- **US29 — 5 points:** Report Delivery or Food Issues.
- **US31 — 3 points:** Food Safety Information.
- **US34 — 3 points:** Cancel Food Request.
- **US39 — 3 points:** Availability Filters.
- **US40 — 7 points:** Accessibility Compliance.
- **US41 — 5 points:** Personal Data Protection.
- **US42 — 5 points:** Password Security.
- **US45 — 5 points:** Data Accuracy and Consistency.
- **US46 — 5 points:** Role-Based Access Control.
- **US47 — 5 points:** Mobile Responsiveness.
- **US48 — 5 points:** Error Handling and Recovery.

### Carryover — 0 points

**Sprint velocity: 70 completed story points.**

## Application screenshots

###Home page
(https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint3_1.png)
(https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint3_2.png)

###Accessibility and delivery preferences
(https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint3_4.png)


###Volunteer registration Business registration Business registration form Recipient registration Login page 
(https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint3_6.png)
(https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint3_7.png)

###Eligibility verification 
(https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint3_8.png)

###Recipient and business workflows
(https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint3_9.png)
(https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint3_10.png)

## Sprint burndown

```mermaid
xychart-beta
    title "Sprint 3 Planned vs. Actual Burndown"
    x-axis ["11/30", "12/02", "12/06", "12/08", "12/09"]
    y-axis "Remaining story points" 0 --> 70
    line [70, 53, 35, 18, 0]
    line [70, 70, 67, 32, 0]
```

- **Blue line:** Planned burndown
- **Green line:** Actual burndown

Burndown milestones:

- **November 23:** Sprint 2 ended with 27 points carrying over.
- **November 30:** The team selected 16 Sprint 3 stories totaling 70 points.
- **December 2:** US31 was in progress. 70 points remained.
- **December 6:** US31 was completed. 67 points remained.
- **December 8:** US07, US17, US21, US22, US29, US34, US39, US42, and US47 were completed. 32 points remained.
- **December 9:** US11, US40, US41, US45, US46, and US48 were completed. Sprint 3 ended with 0 points remaining.

## Sprint retrospective

The team completed 16 of 16 planned stories and 70 of 70 planned points. This
produced a Sprint 3 velocity of 70 points: 100% of the stories and 100% of the
planned points.
Sprint 3 closed the seven stories carried over from Sprint 2 and added food
details, donation confirmation, accessibility, privacy, password security,
consistent food claims, role-based access, mobile layout, and clearer errors.
Work stayed on small branches and pull requests, but most of it merged on
December 7, 8, and 9. The actual burndown stayed nearly flat until December 6,
then dropped steeply. Late merges left little time to catch integration
problems. A missing route component left a blank page, and one volunteer
account had no top-level approval field, so Volunteer Deliveries stayed blocked
until that field was set to `approved`.

### Continue doing

- Use small, story-focused branches and pull requests.
- Review and test teammates' changes before merging.
- Add accessible labels, keyboard support, validation, and useful feedback.
- Keep using Firebase for shared authentication and persistent application data.
- Communicate dependencies and blockers during scrum meetings.

### Start doing

- Agree on shared Firestore field names before implementation, including which `status` field each page reads.
- Prepare shared demo accounts and test data before the presentation.
- Merge earlier in the sprint so integration problems show up before the last day.

### Stop doing

- Stop leaving required fields unset on demo accounts.
- Stop merging most of the sprint on the last two days.

## Product backlog evolution

- Sprint 2 ended with seven stories totaling 27 points still open.
- Sprint 3 selected those carryover stories plus nine more, for 16 stories totaling 70 points.
- All 16 stories totaling 70 points moved to completed.
- No points carried out of Sprint 3.
- Stories that were not selected for Sprint 3 remain on the backlog.
- No new stories were added during Sprint 3.

## GitHub contribution statistics

For commits on `main` from November 30 through December 9, with each member's
Git identities combined:

- **Jarin:** 23 commits, including 11 merge commits.
- **Lavisha:** 10 commits, including 5 merge commits.
- **Sophia:** 13 commits, including 6 merge commits.
- **Karlensky:** 11 commits, including 5 merge commits.
- **Team total:** 57 commits, including 27 merge commits.
