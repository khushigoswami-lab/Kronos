# Kronos /layouts Page Enhancement Plan

## Overview
This document outlines the recommended enhancements for the `/layouts` PPT Master Slide Editor based on analysis of the Kronos project structure and current implementation.

## Goals
1. Improve usability and functionality of the layout editor.
2. Ensure alignment with PPT generation workflow.
3. Maintain security and auditability.

## Detailed Tasks
- [ ] **Add Version Control for Layouts**
  - Implement a version history UI (save as version, view history).
  - Persist versions in the database.
  - Allow reverting to previous versions.

- [ ] **Improve Slot Customization**
  - Add drag-and-drop reordering of slots.
  - Enable inline editing of slot properties.

- [ ] **Integrate Theme Builder Directly**
  - Add controls to modify theme settings (colors, fonts) within the editor.
  - Persist theme changes to the layout document.

- [ ] **Add Preview Mode Toggle**
  - Implement a split-view preview to see changes in real-time.
  - Add a toggle button to switch between edit and preview modes.

- [ ] **Enhance Mobile Experience**
  - Optimize touch interactions for slot manipulation.
  - Ensure asset uploads work smoothly on mobile.

- [ ] **Add Audit Logs**
  - Log user actions (create, edit, delete) with timestamps.
  - Store logs in a dedicated audit table.

- [ ] **Role-Based Access Controls**
  - Verify that only authorized roles (SUPER_ADMIN, CHAPTER_ADMIN) can modify layouts.
  - Implement UI hints/disabled states for unauthorized actions.

## Implementation Priorities
1. Version Control and Slot Customization (high priority).
2. Preview Mode and Theme Builder Integration (medium priority).
3. Mobile Enhancements and Audit Logs (medium priority).
4. Role-Based Access Controls (low priority, mainly verification).

## Testing Strategy
- Unit tests for versioning logic.
- End-to-end tests for drag-and-drop functionality.
- Manual testing on mobile devices.
- Security review for audit log access.

## References
- docs/plans/2026-04-29-ppt-master-slide-editor.md
- src/app/layouts/page.tsx
- ppt-service/templates_*.py (for slot usage patterns)