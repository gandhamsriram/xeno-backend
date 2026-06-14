const Segment = require('../models/Segment');
const Customer = require('../models/Customer');
const Campaign = require('../models/Campaign');
const segmentEngine = require('./segmentEngine');
const campaignSender = require('./campaignSender');

/**
 * Executes a fully automated campaign setup and dispatch sequence based on natural language instructions.
 * @param {string} prompt - The natural language request (e.g. "Increase purchases from dormant shoppers")
 * @returns {Object} Steps logs, segmentId, and campaignId
 */
async function runCampaignAgent(prompt) {
  const steps = [];
  
  // Step 1: Analyze customer data
  steps.push({ step: 'analysis', status: 'running', message: 'Analyzing customer records matching target request...' });
  
  let agentPlan;
  const hasClaude = process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_API_KEY !== 'your_key_here' && process.env.ANTHROPIC_API_KEY.trim() !== '';
  
  if (hasClaude) {
    try {
      const { Anthropic } = require('@anthropic-ai/sdk');
      const options = { apiKey: process.env.ANTHROPIC_API_KEY.trim() };
      const baseUrl = process.env.ANTHROPIC_BASE_URL;
      if (baseUrl && baseUrl.trim() !== '') {
        let url = baseUrl.trim();
        if (url.includes('xiaomimimo.com') && !url.includes('api.xiaomimimo.com') && !url.includes('token-plan')) {
          url = url.replace('xiaomimimo.com', 'api.xiaomimimo.com');
        }
        options.baseURL = url;
      }
      const anthropic = new Anthropic(options);
      const modelName = process.env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-20241022';
      
      const response = await anthropic.messages.create({
        model: modelName,
        max_tokens: 4000,
        temperature: 0.2,
        system: `You are Xeno CRM's Campaign Agent. Given a marketer's request, parse it and create a campaign strategy.
You must output ONLY valid JSON matching this schema:
{
  "segmentName": "Name of the segment (e.g. Dormant Customers 90d)",
  "segmentDescription": "Short explanation of the segment rules",
  "segmentRules": {
    "operator": "AND" | "OR",
    "conditions": [
      { "field": "totalSpend" | "orderCount" | "lastOrderDate" | "city" | "tags", "operator": "gt" | "lt" | "eq" | "contains" | "in", "value": any }
    ]
  },
  "recommendedChannel": "whatsapp" | "sms" | "email" | "rcs",
  "campaignName": "Campaign Name (e.g. Winback Campaign - Dormants)",
  "messageTemplate": "Copywriting text template with placeholders like {{name}}, {{city}}, {{orderCount}}, {{totalSpend}}",
  "rationale": "Short explanation of the audience, channel, and copywriting selections"
}
Note: For date offsets (e.g. "90 days ago"), use format like "90days" with operator "lt" (older than 90 days ago).`,
        messages: [{ role: 'user', content: prompt }]
      });
      
      const textBlock = response.content.find(block => block.type === 'text');
      const text = textBlock ? textBlock.text : '';
      agentPlan = JSON.parse(text.match(/\{[\s\S]*\}/)[0]);
    } catch (err) {
      console.error('Claude Campaign Agent parse failure, falling back to mock logic:', err);
    }
  }
  
  if (!agentPlan) {
    // Heuristics fallback (Mock mode)
    const lower = prompt.toLowerCase();
    let conditions = [];
    let segmentName = 'AI Segment';
    let segmentDescription = 'AI generated target group';
    let recommendedChannel = 'email';
    let messageTemplate = '';
    let campaignName = 'AI Campaign';
    let rationale = '';
    
    if (lower.includes('dormant') || lower.includes('90 days') || lower.includes('90days') || lower.includes('not purchased')) {
      const daysMatch = lower.match(/(\d+)\s*days/);
      const days = daysMatch ? daysMatch[1] : '90';
      conditions.push({ field: 'lastOrderDate', operator: 'lt', value: `${days}days` });
      segmentName = `Dormant Customers (${days}d+)`;
      segmentDescription = `Shoppers who have not purchased in the last ${days} days`;
      recommendedChannel = 'whatsapp'; // Direct channel for dormant shoppers
      messageTemplate = 'Hey {{name}}, we miss you! 🌟 Check out our premium collections and enjoy 20% off on your next order. Code: COMEBACK20.';
      campaignName = `Dormant Re-engagement Push - ${days}d`;
      rationale = `Targeting dormant users via WhatsApp as it has a higher open rate compared to standard channels.`;
    } else if (lower.includes('repeat') || lower.includes('frequent') || lower.includes('loyal') || lower.includes('frequent buyers')) {
      conditions.push({ field: 'orderCount', operator: 'gt', value: 2 });
      segmentName = 'Repeat Buyers';
      segmentDescription = 'Customers with 3 or more total orders';
      recommendedChannel = 'rcs';
      messageTemplate = 'Hi {{name}}! As one of our top customers with {{orderCount}} orders, we want to say thanks with exclusive early access to our Summer arrivals! Shop now.';
      campaignName = 'Loyalty Rewards Exclusive';
      rationale = 'Targeting loyal frequent shoppers via RCS Rich Messages to show high-quality images and product details.';
    } else if (lower.includes('high value') || lower.includes('spend') || lower.includes('5000') || lower.includes('vip')) {
      conditions.push({ field: 'totalSpend', operator: 'gt', value: 5000 });
      segmentName = 'High Spend VIPs (₹5k+)';
      segmentDescription = 'Customers who spent more than ₹5000 in total';
      recommendedChannel = 'email';
      messageTemplate = 'Dear {{name}}, we appreciate your support! As a VIP shopper with total spend of ₹{{totalSpend}}, we invite you to our private sale this weekend.';
      campaignName = 'VIP Private Sale Blast';
      rationale = 'High spenders are best targeted via styled, formal emails reflecting premium branding.';
    } else {
      // Default fallback
      conditions.push({ field: 'orderCount', operator: 'gt', value: 1 });
      segmentName = 'Active Shoppers Segment';
      segmentDescription = 'Shoppers who have ordered at least once';
      recommendedChannel = 'sms';
      messageTemplate = 'Hey {{name}}! Special mid-week offer. Get free shipping inside {{city}} on your next order. Shop now!';
      campaignName = 'Active Shoppers Shipping Promo';
      rationale = 'Defaulting to SMS push for active shoppers to drive quick immediate conversions.';
    }
    
    agentPlan = {
      segmentName,
      segmentDescription,
      segmentRules: { operator: 'AND', conditions },
      recommendedChannel,
      campaignName,
      messageTemplate,
      rationale
    };
  }

  // Update analysis step
  steps[0].status = 'completed';
  steps[0].message = `Analysis complete: Identified segment criteria. Rationale: ${agentPlan.rationale}`;
  
  // Step 2: Create Segment
  steps.push({ step: 'segment', status: 'running', message: 'Creating database audience segment...' });
  const segment = new Segment({
    name: agentPlan.segmentName,
    description: agentPlan.segmentDescription,
    rules: agentPlan.segmentRules
  });
  await segment.save(); // saves and triggers pre-save count
  
  steps[1].status = 'completed';
  steps[1].message = `Created segment "${segment.name}" with audience size of ${segment.audienceSize} matching shoppers.`;

  // Step 3: Channel Selection
  steps.push({ step: 'channel', status: 'running', message: 'Analyzing optimal channel recommendations for segment...' });
  
  // Query matching audience to compute best channel
  const query = segmentEngine.buildQuery(segment.rules);
  const matchedCustomers = await Customer.find(query);
  
  let finalChannel = agentPlan.recommendedChannel;
  if (matchedCustomers.length > 0) {
    const channelCounts = { whatsapp: 0, sms: 0, email: 0, rcs: 0 };
    matchedCustomers.forEach(c => {
      const rec = c.smartChannelRecommendation || 'email';
      channelCounts[rec] = (channelCounts[rec] || 0) + 1;
    });
    
    // Pick highest recommended channel
    let maxChannel = 'email';
    let maxCount = -1;
    Object.keys(channelCounts).forEach(ch => {
      if (channelCounts[ch] > maxCount) {
        maxCount = channelCounts[ch];
        maxChannel = ch;
      }
    });
    finalChannel = maxChannel;
  }
  
  steps[2].status = 'completed';
  steps[2].message = `Selected optimal channel: "${finalChannel}" based on historical engagement patterns of this target audience.`;

  // Step 4: Campaign Registration
  steps.push({ step: 'campaign', status: 'running', message: 'Drafting message copy and registering campaign...' });
  const campaign = new Campaign({
    name: agentPlan.campaignName,
    segmentId: segment._id,
    channel: finalChannel,
    messageTemplate: agentPlan.messageTemplate,
    status: 'draft'
  });
  await campaign.save();
  
  steps[3].status = 'completed';
  steps[3].message = `Created Campaign "${campaign.name}" (Draft ID: ${campaign._id}). Messaging copy: "${campaign.messageTemplate.substring(0, 45)}..."`;

  // Step 5: Launch Campaign
  steps.push({ step: 'launch', status: 'running', message: 'Dispatching campaign messages via Campaign Engine...' });
  
  // Launch asynchronously in background
  await campaignSender.launchCampaign(campaign._id);
  
  steps[4].status = 'completed';
  steps[4].message = `Campaign successfully launched! Delivery logs generated in background.`;

  return {
    success: true,
    steps,
    campaignId: campaign._id,
    segmentId: segment._id
  };
}

module.exports = {
  runCampaignAgent
};
