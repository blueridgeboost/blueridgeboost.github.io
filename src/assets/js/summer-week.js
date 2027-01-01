import {allowsCare} from "./spring-cart.js";

// Ages 8–9 can pair Roblox with a younger project in another subject.
// Use the same booking band on both seats, even when project ages differ.
export const bands = ["6–7", "8–9", "9–12"];

export function summerWeek({dates, days, tracks}, index, rates) {
  const sessions = tracks.flatMap(track => track.sessions.map(session => ({
    ...session, key: track.key + "-" + session.period, id: session.ecwid_id, topic: track.name,
    ages: session.groups[0].age === "8–9" ? bands.slice(1) : bands,
  })));
  return {
    ...rates, dates, days, tracks, sessions, index,
    half: Math.round(rates.half * days / 5),
    full: Math.round(rates.full * days / 5),
  };
}

export function periods(schedule) {
  return schedule === "full" ? ["am", "pm"] : [schedule];
}

export function selection(week, choice, period) {
  return week.sessions.find(s => s.key === choice[period] && s.period === period &&
    (!choice.age || s.ages.includes(choice.age)));
}

export function validate(week, choice) {
  if (!bands.includes(choice.age)) return "Choose a camper’s age group.";
  if (!["am", "pm", "full"].includes(choice.schedule)) return "Choose a schedule.";
  for (const period of periods(choice.schedule)) {
    if (!selection(week, choice, period)) return period === "am" ? "Choose a morning camp." : "Choose an afternoon camp.";
  }
  if (!allowsCare(choice.schedule, choice.care)) return "Choose extended care for your schedule.";
}

export function registrations(weeks, saved) {
  const ids = new Set();
  for (const week of weeks) {
    for (const {id} of week.sessions) {
      if (id == null) continue;
      if (!Number.isSafeInteger(id) || id <= 0 || ids.has(id)) throw Error("Camp checkout is unavailable.");
      ids.add(id);
    }
  }
  return saved.map(choice => {
    const week = weeks[choice.week];
    if (!week || validate(week, choice) || periods(choice.schedule).some(p => !selection(week, choice, p).id))
      throw Error("Registration isn’t available for this selection yet.");
    return {week, choice};
  });
}
