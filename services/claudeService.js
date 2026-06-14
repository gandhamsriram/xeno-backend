const { Anthropic } = require('@anthropic-ai/sdk');

const apiKey = process.env.ANTHROPIC_API_KEY;
const modelName = process.env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-20241022';
let baseUrl = process.env.ANTHROPIC_BASE_URL;
let anthropic;

if (apiKey && apiKey !== 'your_key_here' && apiKey.trim() !== '') {
  const options = { apiKey: apiKey.trim() };
  if (baseUrl && baseUrl.trim() !== '') {
    let url = baseUrl.trim();
    if (url.includes('xiaomimimo.com') && !url.includes('api.xiaomimimo.com') && !url.includes('token-plan')) {
      url = url.replace('xiaomimimo.com', 'api.xiaomimimo.com');
    }
    options.baseURL = url;
  }
  anthropic = new Anthropic(options);
} else {
  console.warn('WARNING: ANTHROPIC_API_KEY is not configured or set to default. Running Claude AI in Mock Demo Mode.');
}

/**
 * Robustly extracts the text block content from Claude API response.
 */
function getTextFromResponse(response) {
  if (!response || !response.content) return '';
  const textBlock = response.content.find(block => block.type === 'text');
  return textBlock ? textBlock.text : '';
}

/**
 * Parses JSON from Claude response, extracting from markdown blocks if necessary.
 */
function cleanAndParseJSON(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    // Attempt to match JSON between ```json and ```
    const match = text.match(/```json\s*([\s\S]*?)\s*```/) || text.match(/```\s*([\s\S]*?)\s*```/);
    if (match && match[1]) {
      try {
        return JSON.parse(match[1].trim());
      } catch (err) {
        throw new Error('Failed to parse extracted JSON block: ' + err.message);
      }
    }
    throw new Error('No valid JSON block found in response');
  }
}

/**
 * 1. Natural Language -> Segment Rules
 */
async function generateSegmentRules(prompt) {
  if (!anthropic) {
    // Return mock rules for testing
    console.log('Using Mock AI Segment Rule Generator');
    const isAtRisk = prompt.toLowerCase().includes('risk') || prompt.toLowerCase().includes('days') || prompt.toLowerCase().includes('dormant');
    const isHighValue = prompt.toLowerCase().includes('high') || prompt.toLowerCase().includes('spend') || prompt.toLowerCase().includes('5000') || prompt.toLowerCase().includes('rich');
    const isCity = prompt.toLowerCase().includes('mumbai') || prompt.toLowerCase().includes('delhi') || prompt.toLowerCase().includes('city');

    let conditions = [];
    let explanation = `Demo Mode (No API Key): Interpreted prompt "${prompt}".`;

    if (isHighValue) {
      conditions.push({ field: 'totalSpend', operator: 'gt', value: 5000 });
      explanation += ' Added condition: Total Spend > ₹5000.';
    }
    if (isAtRisk) {
      conditions.push({ field: 'lastOrderDate', operator: 'lt', value: '60days' });
      explanation += ' Added condition: Last Order Date older than 60 days.';
    }
    if (isCity) {
      conditions.push({ field: 'city', operator: 'in', value: ['Mumbai', 'Delhi'] });
      explanation += ' Added condition: City in [Mumbai, Delhi].';
    }

    if (conditions.length === 0) {
      conditions.push({ field: 'orderCount', operator: 'gt', value: 1 });
      explanation += ' Defaulted condition: Order Count > 1.';
    }

    return {
      segment: {
        rules: {
          operator: 'AND',
          conditions
        }
      },
      explanation
    };
  }

  try {
    const response = await anthropic.messages.create({
      model: modelName,
      max_tokens: 4000,
      temperature: 0,
      system: `You are an expert CRM database engineer. Parse the natural language prompt into valid MongoDB-compatible segment rules JSON.
You must output ONLY valid JSON. Do not include any text before or after the JSON.
Supported fields: "totalSpend" (Number), "orderCount" (Number), "lastOrderDate" (Date, e.g. "Xdays"), "firstOrderDate" (Date, e.g. "Xdays"), "city" (String), "gender" (String), "preferredChannel" (String), "tags" (Array of strings).
Supported operators: "gt", "lt", "eq", "contains", "in".
For date offsets, represent "X days ago" or "haven't bought in X days" as a string value like "Xdays" (e.g. "60days") with operator "lt" (meaning older than X days ago).
For date offsets representing "in the last X days", use operator "gt" with value "Xdays" (meaning newer than X days ago).
Format should be exactly:
{
  "segment": {
    "rules": {
      "operator": "AND" | "OR",
      "conditions": [
        { "field": "totalSpend", "operator": "gt", "value": 5000 }
      ]
    }
  },
  "explanation": "A string explaining why these rules match the user request"
}`,
      messages: [{ role: 'user', content: prompt }]
    });

    return cleanAndParseJSON(getTextFromResponse(response));
  } catch (err) {
    console.error('Claude generateSegmentRules error:', err);
    throw err;
  }
}

/**
 * 2. Generate Personalised Campaign Message
 */
async function generateCampaignMessage({ segmentDescription, brand, channel, tone, goal }) {
  if (!anthropic) {
    console.log('Using Mock AI Message Generator');
    const defaultTemplate = `Hi {{name}}, treat yourself to our bestsellers from ${brand}! Use code CHIP20 at checkout for 20% off. Shop now!`;
    const variants = [
      `Hey {{name}}! 👋 We saw you love shopping from ${brand}. Here is an exclusive offer for your next purchase. Enjoy free shipping inside {{city}}!`,
      `Hello {{name}}, we miss you at ${brand}! 🌟 Check out our new arrivals and see why shoppers in {{city}} choose us.`,
      `Hi {{name}}! Quick heads up: Your special brand discount from ${brand} expires in 24 hours. Don't miss out!`
    ];
    return {
      message: defaultTemplate,
      variants
    };
  }

  try {
    const systemPrompt = `You are a professional copywriting assistant specialized in D2C e-commerce CRM marketing.
Generate a highly converting campaign message template for the specified channel (${channel}) and tone (${tone}).
Use placeholders like {{name}}, {{city}}, {{totalSpend}}, and {{orderCount}} for personalization.
You must output ONLY valid JSON.
Format:
{
  "message": "The main message template",
  "variants": [
    "Variant 1 template",
    "Variant 2 template",
    "Variant 3 template"
  ]
}`;

    const prompt = `Brand Name: ${brand}
Target Audience Segment: ${segmentDescription}
Channel: ${channel} (can be WhatsApp, SMS, Email, RCS)
Tone of Voice: ${tone} (e.g., professional, friendly, urgent, casual)
Campaign Goal: ${goal} (e.g., re-engagement, discount sales, feedback, welcome)`;

    const response = await anthropic.messages.create({
      model: modelName,
      max_tokens: 4000,
      temperature: 0.7,
      system: systemPrompt,
      messages: [{ role: 'user', content: prompt }]
    });

    return cleanAndParseJSON(getTextFromResponse(response));
  } catch (err) {
    console.error('Claude generateCampaignMessage error:', err);
    throw err;
  }
}

/**
 * 3. General AI Assistant (Multi-turn Chat)
 */
async function chatWithAssistant(messages, context) {
  if (!anthropic) {
    console.log('Using Mock AI Assistant Chat');
    const userMsg = messages[messages.length - 1].content.toLowerCase();
    
    let reply = `I'm currently running in Demo Mode since the Anthropic API Key is not set.\n\nHere is what I can tell you about your CRM based on context:\n`;
    reply += `- **Total Customers**: ${context.customerCount || 500}\n`;
    reply += `- **Segments Defined**: ${context.segments ? context.segments.length : 0}\n`;
    reply += `- **Recent Campaigns**: ${context.recentCampaigns ? context.recentCampaigns.length : 0}\n\n`;

    if (userMsg.includes('target') || userMsg.includes('re-engage') || userMsg.includes('who')) {
      reply += `💡 **Recommendation**: You should target your "At Risk" segment (customers who haven't ordered in 60+ days but have a high average spend). A quick WhatsApp campaign with an incentive like free shipping usually drives a 15-20% re-engagement rate.`;
    } else if (userMsg.includes('segment') || userMsg.includes('create')) {
      reply += `💡 **Suggested Action**: You could create a segment of **"Delhi/Mumbai High Spenders"**. Below is a button to auto-fill this segment for you in the Segment Builder.`;
    } else {
      reply += `Feel free to ask me about targeting strategies, segment creation, or campaign optimization.`;
    }

    return { reply };
  }

  try {
    const systemPrompt = `You are XenoCRM's AI Marketing Assistant. Your job is to act as a marketing strategist and data consultant.
You have real-time context about the brand's current CRM state.
Context:
- Customer Count: ${context.customerCount}
- Active Segments: ${JSON.stringify(context.segments)}
- Recent Campaigns & Performance: ${JSON.stringify(context.recentCampaigns)}

Answer the user's questions professionally, providing data-backed suggestions. 
If they ask for segment ideas, explain your strategy and describe the segment rules clearly.
Format your responses using Markdown. Feel free to structure replies with lists, bold text, or tables.`;

    const response = await anthropic.messages.create({
      model: modelName,
      max_tokens: 4000,
      temperature: 0.7,
      system: systemPrompt,
      messages: messages.map(m => ({ role: m.role, content: m.content }))
    });

    return { reply: getTextFromResponse(response) };
  } catch (err) {
    console.error('Claude chatWithAssistant error:', err);
    throw err;
  }
}

/**
 * 4. Campaign Performance Insights
 */
async function generateCampaignInsights(campaignStats, campaignLogs) {
  if (!anthropic) {
    console.log('Using Mock Campaign Insights Generator');
    const sent = campaignStats.stats.sent || 0;
    const delivered = campaignStats.stats.delivered || 0;
    const opened = campaignStats.stats.opened || 0;
    const clicked = campaignStats.stats.clicked || 0;
    const converted = campaignStats.stats.converted || 0;

    const deliveryRate = sent > 0 ? ((delivered / sent) * 100).toFixed(1) : 0;
    const openRate = delivered > 0 ? ((opened / delivered) * 100).toFixed(1) : 0;
    const clickRate = opened > 0 ? ((clicked / opened) * 100).toFixed(1) : 0;
    const conversionRate = clicked > 0 ? ((converted / clicked) * 100).toFixed(1) : 0;

    const summary = `Based on performance metrics for **"${campaignStats.name}"**, the delivery rate is healthy at **${deliveryRate}%**. The open rate is **${openRate}%**, and of those who opened, **${clickRate}%** clicked through, leading to a final conversion rate of **${conversionRate}%**. This indicates that the message copy was highly relevant, but there is still room to optimize the call to action.`;

    const suggestions = [
      'Increase clicks by putting the discount code directly in the first sentence.',
      'A/B test a friendly/urgent tone variation next time to lift open rates.',
      'For customers who opened but did not click, trigger a follow-up WhatsApp push within 24 hours.'
    ];

    return { summary, suggestions };
  }

  try {
    const systemPrompt = `You are a senior CRM analytics consultant. Analyze the provided campaign stats and logs to generate a comprehensive insights report.
Output ONLY valid JSON matching this schema:
{
  "summary": "A 3-4 sentence analytical summary of the performance (strengths, weaknesses, rates)",
  "suggestions": [
    "Suggestion 1 to improve conversion rates",
    "Suggestion 2 to improve click rates",
    "Suggestion 3 to improve delivery/channels"
  ]
}`;

    const prompt = `Campaign Name: ${campaignStats.name}
Channel: ${campaignStats.channel}
Message Template: ${campaignStats.messageTemplate}
Campaign Stats: ${JSON.stringify(campaignStats.stats)}
Sample Customer Logs (Recent): ${JSON.stringify(campaignLogs.slice(0, 5))}`;

    const response = await anthropic.messages.create({
      model: modelName,
      max_tokens: 4000,
      temperature: 0.5,
      system: systemPrompt,
      messages: [{ role: 'user', content: prompt }]
    });

    return cleanAndParseJSON(getTextFromResponse(response));
  } catch (err) {
    console.error('Claude generateCampaignInsights error:', err);
    throw err;
  }
}

module.exports = {
  generateSegmentRules,
  generateCampaignMessage,
  chatWithAssistant,
  generateCampaignInsights
};
