import { configureStore, createSlice } from "@reduxjs/toolkit";
/** Planning choices shared by the sky, the station list and the comparison. */
const blank = { picks: {}, excluded: [], candidate: 0, focus: null, extra: 0 };
const flip = (list, id) =>
  list.includes(id) ? list.filter((s) => s !== id) : [...list, id];
const planning = createSlice({
  name: "planning",
  initialState: blank,
  reducers: {
    pick: (s, { payload: { campaign, sites } }) => {
      s.picks[campaign] = sites;
    },
    drop: (s, { payload }) => {
      delete s.picks[payload];
    },
    exclude: (s, { payload }) => {
      s.excluded = flip(s.excluded, payload);
    },
    extra: (s, { payload }) => {
      s.extra = payload;
    },
    candidate: (s, { payload }) => {
      s.candidate = payload;
    },
    focus: (s, { payload }) => {
      s.focus = payload;
    },
    clear: () => blank,
  },
});
export const plan = planning.actions;
export const toggled = flip;
export const store = configureStore({
  reducer: { planning: planning.reducer },
});
