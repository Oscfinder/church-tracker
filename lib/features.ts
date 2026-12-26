/**
 * Home cells are not taking attendance for now. While this is false:
 *  - a leader's scope ignores the home cells they lead (no Check-in, no My people, no My to-do for them; a leader sees only the virtual cells,
 *    homogeneous groups and fellowships they lead);
 *  - Check-in, the "Submit attendance" panel and the Oversight attendance check leave home cells out.
 * Home cells themselves stay: the Home cell field on a person's profile, Church structure, and "joining a home cell makes a person Integrated" all work as before.
 * Existing data and columns are untouched. Switch this to true to bring home cell attendance back.
 */
export const HOME_CELL_ATTENDANCE_ENABLED = false;
