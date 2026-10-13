export function validDailyGoal(value: number) {
  return Number.isSafeInteger(value) && value > 0 ? value : 20;
}
