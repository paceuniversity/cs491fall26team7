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

**Sprint velocity: 64 completed story points.**

## Application screenshots

### Home page

![RePlate home page](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint1-home.png)

### Recipient registration

![Recipient registration page](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint1-recipient-registration.png)

### Business registration

![Business registration page](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint1-business-registration.png)

### Eligibility verification

![Eligibility verification page](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint1-eligibility.png)

### Food listing management

![Food listing management page](https://github.com/paceuniversity/cs491fall26team7/blob/main/sprint1_images/sprint1-food-listing.png)

## Sprint burndown

```mermaid
xychart-beta
    title "Sprint 1 Remaining Story Points"
    x-axis ["10/21", "10/25", "10/28", "11/01", "11/02"]
    y-axis "Remaining points" 0 --> 28
    line [28, 19, 11, 3, 0]
```

Burndown milestones:

- **October 21:** 28 points remaining.
- **October 25:** US01, US02, and US14 completed; 19 points remaining.
- **October 28:** US15 and US16, US18 completed; 8 points remaining.
- **November 1:** US03 and US04 completed; 0 points remaining.
- **November 2:** Sprint ended all user stories complete.

## Sprint retrospective

The team delivered the core RePlate user flows and completed 89% of the planned story points. Firebase enabled shared authentication and recipient/business data persistence. Focused branches and pull requests made parallel work possible. The main issue was late integration: some features looked complete in the UI but did not yet satisfy their full persistence or integration acceptance criteria.

### Continue doing

- Use small, story-focused branches and pull requests.
- Review teammates' changes before merging.
- Add accessible labels, validation, and useful error messages.

### Start doing

- Agree on Firebase configuration, collections, and security rules at the beginning of the sprint.
- Communicating often and reviewing teammate's commits.

### Stop doing

- Stop counting UI-only or console-only behavior as a completed story.
- Stop postponing integration until the end of the sprint.
- Stop assuming that we will have time to carry over points to the next sprint.


## Product backlog evolution

The backlog changed after requirements discovery and peer-team validation:

- The initial requirements contained 22 functional stories.
- Peer feedback exposed missing administrative, verification, training, safety, privacy, and reliability needs.
- The backlog expanded to 53 stories.
- The current backlog contains US01–US39 as functional requirements and US40–US53 as non-functional requirements.

## GitHub contribution statistics

For commits on `main` from October 21 through November 2:

- **Jarin:** 17 commits, including 9 merge commits.
- **Lavisha:** 15 commits, including 2 merge commits.
- **Sophia:** 11 commits, including 2 merge commit.
- **Karlensky:** 10 commits, including 4 merge commits.
- **Team total:** 49 commits, including 15 merge commits.

## Current limitations and next steps

- Food listings currently use in-memory state, so they do not persist after a reload.
- Confirm and document the deployed Firestore secu
