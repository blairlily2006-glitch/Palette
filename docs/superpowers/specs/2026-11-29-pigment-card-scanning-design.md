# Pigment Card Scanning Design

Date: 2026-11-29
Status: Approved in chat; awaiting written-spec review

## Goal

Let users add multiple custom pigments from a photographed or imported printed
color chart, without replacing the existing single-pigment form. Images and OCR
must be processed on the user's device and must not be uploaded to a service.

## Existing project constraints

- The app is a static, vanilla HTML/CSS/JavaScript web app.
- Custom pigments, checked pigments, and removals are stored in localStorage.
- A custom pigment currently has `id`, `name`, `color`, `type`, and `media`.
- Adding a custom pigment automatically checks it for the active medium.
- Preserve all existing uncommitted work. Integrate changes with the current
  project state rather than reverting it.

## User flow

1. In My Pigments, retain the existing add button and offer a separate Scan
   Color Card action.
2. The user captures a chart or chooses an image from the photo library.
3. The user crops the chart and adjusts its perspective/alignment.
4. A chart template defaults to 7 columns by 6 rows with diagonal swatches.
   Rows, columns, and diagonal orientation can be adjusted.
5. The app samples each swatch's pigment region and runs Simplified Chinese
   and Latin OCR in a browser worker. The photo remains in browser memory.
6. Show recognized cells in an editable grid. Users can edit names and colors,
   select entries, and review uncertain OCR results before importing.
7. Batch-add selected entries to the existing custom pigment store. Flag
   duplicate names for review rather than silently duplicating them.
8. Imported pigments retain the current behavior: available to all supported
   media and checked for the active medium.

## Recognition and uncertainty

- OCR and color sampling provide suggestions, not verified pigment data.
- Sampling should avoid the printed label and white portion of diagonal
  swatches; use a robust representative sample from the colored region.
- OCR confidence should be used to flag entries needing review.
- Lighting, glare, paper, camera processing, print quality, perspective, and
  small text can reduce color and name accuracy. Users can correct both before
  import.
- If automatic grid detection is unreliable, provide manual crop/grid controls
  rather than importing a silently incorrect layout.

## Technical approach

- Keep the project static and avoid introducing a backend.
- Run image processing and OCR in a Web Worker to keep the UI responsive.
- Host the OCR runtime and Simplified Chinese model as static same-origin
  assets; do not send user images to an OCR vendor or remote API.
- Use the existing localStorage schema and escaping conventions. Do not persist
  source photos unless the user explicitly requests that in a later feature.
- Keep the existing manual add form fully functional.

## Failure and recovery

- Unsupported/unreadable image: explain the problem and allow another image.
- OCR or worker failure: retain the crop and allow manual name entry.
- Invalid or empty color sample: mark that cell for correction; do not create a
  pigment with a fabricated value.
- Import failure: do not partially clear the review state; report how many
  items were added and which were skipped.
- Duplicate names are shown to the user with a choice to skip or import as a
  distinct pigment.

## Acceptance criteria

- A user can open the scanner from My Pigments and choose camera or library
  input on supported mobile browsers.
- The chart can be cropped and aligned, and its row/column template adjusted.
- Each recognized cell has editable name and color values before import.
- Selected cells can be added in one action; names and colors persist after
  reload and participate in the existing recipe selection flow.
- Existing manual add, pigment search, remove, medium selection, and recipe
  behavior continue to work.
- User image bytes are never sent over the network. OCR assets may be loaded
  from the app's same origin.
- Tests cover grid geometry, diagonal color sampling, OCR-result normalization,
  duplicate handling, batch persistence, and existing pigment workflows.

## Scope boundary

The first version targets printed color cards with regular grids and diagonal
swatches, including the supplied 7-by-6 reference. It does not promise
unassisted recognition of arbitrary chart layouts, branded pigment databases,
or colorimetric accuracy from uncontrolled photographs.
