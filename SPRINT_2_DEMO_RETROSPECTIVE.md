# RePlate Sprint 2 Demo and Retrospective

**Presentation date:** November 23, 2026 
**Sprint result:** 14 of 21 planned stories completed; 64 of 91 planned story points completed.

## Sprint goal

Deliver the RePlate MVP foundation with role-based account access, recipient eligibility and accessibility flows, business registration, volunteer registration UI, and surplus-food listing management.

## Demo links

- **Repository:** [paceuniversity/cs491fall26team7](https://github.com/paceuniversity/cs491fall26team7)
- **Demo video:** [RePlate Demo](https://drive.google.com/file/d/1LG239b58r6si6DdNU0ASK46CHxenUtQ3/view?usp=sharing)
- **GitHub Insights:** [Contributors](https://github.com/paceuniversity/cs491fall26team7/graphs/contributors) | [Activity](https://github.com/paceuniversity/cs491fall26team7/activity)


## Stories planned versus implemented
- **Planned points:** 91 points
- **Completed points:** 64 points

## Integration work and team collaboration

During final integration, Sophia connected recipient registration with the eligibility-verification workflow. She updated `Register.jsx`, `eligibility.js`, and `EligibilityVerification.jsx` so registered recipients can use the new verification process.

This work crossed the original story/file assignments and helped integrate Jarin’s registration work with the eligibility-verification feature.

### Completed — 14 stories, 64 points

	                      
- **US13 — 5 points:** Recipient Notifications.
- **US23 — 5 points:** Manual Eligibility Review.
- **US25 — 5 points:** Admin Account and Dashboard.
- **US30 — 5 points:** Review Reported Incidents.
- **US36 — 3 points:** Password Recovery.
- **US19 — 5 points:** View Delivery Opportunities.
- **US20 — 5 points:** Accept Delivery Request.
- **US22 — 3 points:** Update Delivery Status.
- **US05 — 5 points:** Find Nearby Food.
- **US08 — 5 points:** Request free Food.
- **US09 — 5 points:** Request Free Delivery.
- **US24 — 5 points:** Volunteer Verification.
- **US26 — 5 points:** In-Home Delivery Training.
- **US12 - 3 points:** Adjustable Text Size.

### Carryover — 27 points
- **US11 — 5 points:** Accessible Communication Prompts.
- **US17 — 3 points:** Donation Confirmation.
- **US21 — 5 points:** Optimized Delivery Route.
- **US29 — 5 points:** Report Delivery or Food Issues.
- **US31 — 3 points:** Food Safety Information.
- **US34 — 3 points:** Cancel Food Request.
- **US39 — 3 points:** Availability Filters.

**Sprint velocity: 64 completed story points.**

## Application screenshots

### Home page
![RePlate home page hero](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint2_images/1.png)
![RePlate role selection](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint2_images/2.png)
### Accessibility and delivery preferences
![Accessibility preference options](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint2_images/3.png)
![Accessibility preference instructions](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint2_images/4.png)

### Account registration and login
![Volunteer registration](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint2_images/4.png)
![Business registration](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint2_images/5.png)
![Business registration form](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint2_images/6.png)
![Recipient registration](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint2_images/7.png)
![Login page](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint2_images/8.png)

### Eligibility verification
![Eligibility verification](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint2_images/9.png)
### Recipient and business workflows
![Available food donations](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint2_images/10.png)
![Food listings](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint2_images/11.png)

### Administration
![Admin dashboard overview](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint2_images/12.png)
![Admin volunteer approvals](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint2_images/13.png)
![Admin eligibility reviews](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint2_images/14.png)
![Admin incident reports](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint2_images/15.png)
![Admin incident reports](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint2_images/16.png)


## Sprint burndown

```mermaid
xychart-beta
    title "Sprint 2 Planned vs. Actual Burndown"
    x-axis ["11/04", "11/11", "11/15", "11/21", "11/23"]
    y-axis "Remaining story points" 0 --> 91
    line [91, 68, 45, 22, 0]
    line [91, 68, 63, 50, 27]
```

- **Blue line:** Planned burndown
- **Green line:** Actual burndown
Burndown milestones:
- **November 2:** Sprint 1 ended with all Sprint 1 stories complete.
- **November 4:** The team selected 21 Sprint 2 stories totaling 91 points.
- **November 11:** US08, US12, US19, US20, and US25 were completed; 68 points remained.
- **November 15:** US05 was completed; 63 points remained.
- **November 21:** US09, US24, and US36 were completed; 50 points remained.
- **November 23:** US13, US22, US23, US26, and US30 were completed. Sprint 2 ended with 27 points carrying over.
  
## Sprint retrospective
The team completed 14 of 21 planned stories and 64 of 91 planned points. This
produced a Sprint 2 velocity of 64 points: approximately 67% of the stories and
70% of the planned points.
Sprint 2 expanded RePlate beyond its initial account and listing foundation.
The team delivered recipient food discovery and requests, volunteer approval
and delivery workflows, manual eligibility review, administration, password
recovery, adjustable text size, and volunteer training. Work was divided across
small branches and pull requests, but many integrations and styling changes
arrived near the end of the sprint. This produced a steep late burndown and left
seven stories for the next sprint.

### Continue doing
- Use small, story-focused branches and pull requests.
- Review and test teammates' changes before merging.
- Add accessible labels, keyboard support, validation, and useful feedback.
- Keep using Firebase for shared authentication and persistent application data.
- Communicate dependencies and blockers during scrum meetings.
- 
### Start doing
- Define shared Firestore collections, field names, and security rules before implementation.
- Use a Definition of Done requiring integration, tests, responsive styling, and verified acceptance criteria.
- Integrate dependent stories earlier instead of waiting until the final days.
- Add continuous integration for tests, ESLint, and production builds.
- Prepare shared demo accounts and test data before the retrospective.
- 
### Stop doing
- Stop treating UI placeholders or partially integrated behavior as completed stories.
- Stop postponing Firebase rules, shared data contracts, and end-to-end testing.
- Stop making large last-minute styling and integration changes.
- Stop assuming unfinished work can be absorbed without affecting Sprint 3.
- 
## Product backlog evolution
- The initial requirements contained 22 functional stories.
- Peer feedback exposed missing administrative, verification, training, safety, privacy, and reliability needs.
- The backlog expanded to 53 stories.
- The current backlog contains US01–US39 as functional requirements and US40–US53 as non-functional requirements.
- Sprint 2 selected 21 stories totaling 91 points from the expanded backlog.
- Fourteen stories totaling 64 points moved to completed.
- Seven stories totaling 27 points remain in the backlog for reprioritization:
  - US11 — Accessible Communication Prompts (5 points)
  - US17 — Donation Confirmation (3 points)
  - US21 — Optimized Delivery Route (5 points)
  - US29 — Report Delivery or Food Issues (5 points)
  - US31 — Food Safety Information (3 points)
  - US34 — Cancel Food Request (3 points)
  - US39 — Availability Filters (3 points)
- No new stories were added during Sprint 2; story statuses and priorities changed as implementation exposed integration dependencies.
  
## GitHub contribution statistics
For commits on `main` from November 4 through November 23, with each member's
Git identities combined:
- **Jarin:** 34 commits, including 17 merge commits.
- **Lavisha:** 11 commits, including 4 merge commits.
- **Sophia:** 37 commits, including 16 merge commits.
- **Karlensky:** 39 commits, including 6 merge commits.
- **Team total:** 121 commits, including 43 merge commits.
