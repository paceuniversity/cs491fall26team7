# RePlate Sprint 1 Demo and Retrospective

**Presentation date:** November 2, 2026  
**Sprint result:** 7 of 8 planned stories completed; 25 of 28 planned story points completed.

## Sprint goal

Deliver the RePlate MVP foundation with role-based account access, recipient eligibility and accessibility flows, business registration, volunteer registration UI, and surplus-food listing management.

## Demo links

- **Repository:** [paceuniversity/cs491fall26team7](https://github.com/paceuniversity/cs491fall26team7)
- **Demo video:** We still have to record and then add it.
- **GitHub Insights:** [Contributors](https://github.com/paceuniversity/cs491fall26team7/graphs/contributors) | [Activity](https://github.com/paceuniversity/cs491fall26team7/activity)


## Stories planned versus implemented
- **Planned points : ** 28 points
- **Completed points: ** 25 points

### Completed — 7 stories, 25 points

- **US01 — 3 points:** Recipient account registration.
- **US02 — 3 points:** Login and authentication.
- **US03 — 5 points:** Recipient eligibility verification using synthetic records, with the result saved for the authenticated recipient.
- **US04 — 3 points:** Accessibility and delivery preferences, with validation and authorized persistence.
- **US14 — 3 points:** Business account registration.
- **US15 — 5 points:** Create surplus-food listings.
- **US16 — 3 points:** Edit and remove surplus-food listings.

### Carryover — 1 story, 3 points

- **US18 — 3 points:** Volunteer account registration is not complete. The form and validation exist, but submission currently logs form data instead of creating a Firebase Authentication account and Firestore profile.

**Sprint velocity: 25 completed story points.**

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

Burndown milestones:

- **October 21:** 28 points remaining.
- **October 25:** US01, US02, and US14 completed; 19 points remaining.
- **October 28:** US15 and US16 completed; 11 points remaining.
- **November 1:** US03 and US04 completed; 3 points remaining.
- **November 2:** Sprint ended with US18 carrying over; 3 points remaining.

## Sprint retrospective

The team delivered the core RePlate user flows and completed 89% of the planned story points. Firebase enabled shared authentication and recipient/business data persistence. Focused branches and pull requests made parallel work possible. The main issue was late integration: some features looked complete in the UI but did not yet satisfy their full persistence or integration acceptance criteria.

### Continue doing

- Use small, story-focused branches and pull requests.
- Review teammates' changes before merging.
- Add accessible labels, validation, and useful error messages.

### Start doing

- Agree on Firebase configuration, collections, and security rules at the beginning of the sprint.

### Stop doing

- Stop counting UI-only or console-only behavior as a completed story.
- Stop postponing integration until the end of the sprint.


## Product backlog evolution

The backlog changed after requirements discovery and peer-team validation:

- The initial requirements contained 22 functional stories.
- Peer feedback exposed missing administrative, verification, training, safety, privacy, and reliability needs.
- The backlog expanded to 53 stories.
- The current backlog contains US01–US39 as functional requirements and US40–US53 as non-functional requirements.
- US18 will return to the backlog for Firebase account/profile integration and completion.

## GitHub contribution statistics

For commits on `main` from October 21 through November 2:

- **Jarin:** 16 commits, including 8 merge commits.
- **Lavisha:** 13 commits, including 2 merge commits.
- **Sophia:** 10 commits, including 1 merge commit.
- **Karlensky:** 10 commits, including 4 merge commits.
- **Team total:** 49 commits, including 15 merge commits.

## Current limitations and next steps

- Complete US18 by creating the volunteer Firebase Authentication account and Firestore profile.
- Food listings currently use in-memory state, so they do not persist after a reload.
- Confirm and document the deployed Firestore security rules.
