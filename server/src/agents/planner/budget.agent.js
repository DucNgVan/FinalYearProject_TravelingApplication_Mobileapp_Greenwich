function runBudgetAgent(state) {
  const totalBudget = Math.max(0, Number(state.input.budgetPerPerson) || 3000000);
  const daysCount = Math.max(1, Number(state.input.daysCount) || 1);
  const perDayBudget = Math.round(totalBudget / daysCount);

  return {
    totalBudget,
    perDayBudget,
    dailyActivityAndFoodCap: Math.round(perDayBudget * 0.65),
    accommodationAndTransitReserve: Math.round(totalBudget * 0.35),
    travelMode: state.input.travelMode || 'solo',
    currency: 'VND',
  };
}

module.exports = {
  runBudgetAgent,
};
