/**
 * Segment Engine
 * Converts raw segment conditions into MongoDB query objects.
 */

function parseConditionValue(field, operator, value) {
  // 1. Date fields parsing
  if (field === 'lastOrderDate' || field === 'firstOrderDate' || field.endsWith('Date')) {
    if (typeof value === 'string' && value.match(/^\d+days$/)) {
      const days = parseInt(value.replace('days', ''), 10);
      return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    }
    const date = new Date(value);
    return isNaN(date.getTime()) ? value : date;
  }

  // 2. Numeric fields parsing
  if (field === 'totalSpend' || field === 'orderCount') {
    const num = Number(value);
    return isNaN(num) ? value : num;
  }

  // 3. Array value parsing for 'in' operator
  if (operator === 'in') {
    if (typeof value === 'string') {
      try {
        const cleaned = value.trim().replace(/'/g, '"');
        const parsed = JSON.parse(cleaned);
        return Array.isArray(parsed) ? parsed : [value];
      } catch (e) {
        return value.split(',').map(s => s.trim().replace(/^['"]|['"]$/g, ''));
      }
    }
    return Array.isArray(value) ? value : [value];
  }

  // 4. Default return
  return value;
}

/**
 * Builds a MongoDB filter query from the segment rule rules.
 * @param {Object} rules - The rules object { operator: "AND"|"OR", conditions: [...] }
 * @returns {Object} MongoDB query filter object
 */
function buildQuery(rules) {
  if (!rules || !rules.conditions || !Array.isArray(rules.conditions) || rules.conditions.length === 0) {
    return {};
  }

  const queryConditions = rules.conditions.map(condition => {
    const { field, operator, value } = condition;
    const parsedValue = parseConditionValue(field, operator, value);

    switch (operator) {
      case 'gt':
        return { [field]: { $gt: parsedValue } };
      case 'lt':
        return { [field]: { $lt: parsedValue } };
      case 'eq':
        return { [field]: parsedValue };
      case 'contains':
        // For array fields or string fields, $regex works nicely
        return { [field]: { $regex: String(parsedValue), $options: 'i' } };
      case 'not_contains':
        return { [field]: { $not: { $regex: String(parsedValue), $options: 'i' } } };
      case 'in':
        return { [field]: { $in: parsedValue } };
      default:
        return { [field]: parsedValue };
    }
  });

  if (rules.operator === 'OR') {
    return { $or: queryConditions };
  } else {
    return { $and: queryConditions };
  }
}

module.exports = {
  buildQuery,
  parseConditionValue
};
