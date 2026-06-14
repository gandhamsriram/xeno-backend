const axios = require('axios');
const mongoose = require('mongoose');
const Customer = require('../models/Customer');
const Campaign = require('../models/Campaign');
const Segment = require('../models/Segment');
const CommunicationLog = require('../models/CommunicationLog');
const segmentEngine = require('./segmentEngine');

// Channel service base URL from environment
const CHANNEL_SERVICE_URL = process.env.CHANNEL_SERVICE_URL || 'http://localhost:5001';

/**
 * Helper to replace placeholders like {{name}}, {{city}} in message templates.
 */
function personalizeMessage(template, customer) {
  return template
    .replace(/\{\{name\}\}/gi, customer.name || '')
    .replace(/\{\{city\}\}/gi, customer.city || '')
    .replace(/\{\{totalSpend\}\}/gi, String(customer.totalSpend || 0))
    .replace(/\{\{orderCount\}\}/gi, String(customer.orderCount || 0))
    .replace(/\{\{phone\}\}/gi, customer.phone || '')
    .replace(/\{\{email\}\}/gi, customer.email || '');
}

/**
 * Helper delay function.
 */
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Launches a campaign by targeting customers, generating logs, and batching deliveries.
 * @param {string} campaignId - ID of the campaign to launch
 */
async function launchCampaign(campaignId) {
  const campaign = await Campaign.findById(campaignId);
  if (!campaign) {
    throw new Error('Campaign not found');
  }

  // Update campaign status to running
  campaign.status = 'running';
  await campaign.save();

  // Fetch segment
  const segment = await Segment.findById(campaign.segmentId);
  if (!segment) {
    campaign.status = 'draft';
    await campaign.save();
    throw new Error('Target Segment not found');
  }

  /* 
     SCALABILITY NOTE: REDIS CACHE FOR SEGMENT AUDIENCE CACHING
     Placeholder: For production systems, the list of matching customer IDs for a segment
     can be calculated and cached in Redis. We would check the cache here:
     
     const cachedAudience = await redis.get(`segment:${segment._id}:audience`);
     let customerIds = cachedAudience ? JSON.parse(cachedAudience) : null;
     if (!customerIds) { ... fetch from DB and write to Redis with an expiration ... }
  */

  // Fetch target customer list using MongoDB aggregation pipeline
  const query = segmentEngine.buildQuery(segment.rules);
  const customers = await Customer.find(query);

  // Set total stats
  campaign.stats.total = customers.length;
  await campaign.save();

  // If no customers matched, mark completed immediately
  if (customers.length === 0) {
    campaign.status = 'completed';
    await campaign.save();
    return;
  }

  // Split target customers into batches of 50
  const BATCH_SIZE = 50;
  const DELAY_MS = 100;

  /*
     SCALABILITY NOTE: BULL/BULLMQ QUEUE FOR PRODUCTION-SCALE JOB PROCESSING
     Placeholder: Instead of processing batches in-memory via setTimeout, we would
     push jobs onto a BullMQ queue for distributed workers to handle:
     
     await campaignQueue.add('processCampaign', { campaignId, customerIds }, { attempts: 3 });
     This keeps the Express process lightweight, survives server crashes, and supports horizontal scaling.
  */

  // Process asynchronously in background
  (async () => {
    try {
      for (let i = 0; i < customers.length; i += BATCH_SIZE) {
        const batch = customers.slice(i, i + BATCH_SIZE);
        
        // Process each customer in the current batch
        await Promise.all(batch.map(async (customer) => {
          const recipient = campaign.channel === 'email' ? customer.email : customer.phone;
          const message = personalizeMessage(campaign.messageTemplate, customer);

          // 1. Create CommunicationLog in 'queued' status
          const log = new CommunicationLog({
            campaignId: campaign._id,
            customerId: customer._id,
            channel: campaign.channel,
            recipient,
            messageText: message,
            status: 'queued'
          });
          await log.save();

          try {
            // 2. Deliver to Channel Service
            const response = await axios.post(`${CHANNEL_SERVICE_URL}/api/deliver`, {
              logId: log._id,
              recipient,
              channel: campaign.channel,
              message,
              campaignId: campaign._id,
              customerId: customer._id
            });

            if (response.status === 200 && response.data.accepted) {
              // 3. Update Log to 'sent'
              log.status = 'sent';
              log.statusHistory.push({ status: 'sent', timestamp: new Date() });
              await log.save();

              // 4. Increment Campaign.stats.sent
              await Campaign.findByIdAndUpdate(campaign._id, {
                $inc: { 'stats.sent': 1 }
              });
            } else {
              throw new Error('Delivery not accepted by channel-service');
            }
          } catch (deliveryError) {
            console.error(`Delivery failed for customer ${customer._id}:`, deliveryError.message);
            // Initiate Retry Mechanism
            await handleRetry(log);
          }
        }));

        // Delay between batches
        if (i + BATCH_SIZE < customers.length) {
          await delay(DELAY_MS);
        }
      }

      // Mark campaign completed
      await Campaign.findByIdAndUpdate(campaign._id, {
        status: 'completed'
      });
      console.log(`Campaign ${campaign._id} processing completed successfully.`);
    } catch (err) {
      console.error(`Error processing campaign launch ${campaignId}:`, err);
      await Campaign.findByIdAndUpdate(campaign._id, {
        status: 'draft' // Reset back if severe error
      });
    }
  })();
}

async function handleRetry(log) {
  const nextAttempt = log.attempts + 1;
  
  if (nextAttempt <= 4) {
    log.attempts = nextAttempt;
    log.status = 'queued';
    log.statusHistory.push({
      status: 'queued',
      timestamp: new Date()
    });
    await log.save();

    console.log(`[Retry Mechanism] Retrying log ${log._id} (Attempt #${nextAttempt - 1} Retry)...`);

    // Run delivery in the background after a short delay
    setTimeout(async () => {
      try {
        const response = await axios.post(`${CHANNEL_SERVICE_URL}/api/deliver`, {
          logId: log._id,
          recipient: log.recipient,
          channel: log.channel,
          message: log.messageText,
          campaignId: log.campaignId,
          customerId: log.customerId
        });

        if (response.status === 200 && response.data.accepted) {
          const wasSentBefore = log.statusHistory.some(h => h.status === 'sent');
          
          log.status = 'sent';
          log.statusHistory.push({ status: 'sent', timestamp: new Date() });
          await log.save();

          if (!wasSentBefore) {
            await Campaign.findByIdAndUpdate(log.campaignId, {
              $inc: { 'stats.sent': 1 }
            });
          }
          console.log(`[Retry Mechanism] Log ${log._id} retry #${nextAttempt - 1} accepted.`);
        } else {
          throw new Error('Delivery not accepted by channel-service during retry');
        }
      } catch (err) {
        console.error(`[Retry Mechanism] Log ${log._id} retry #${nextAttempt - 1} send failed:`, err.message);
        await handleRetry(log);
      }
    }, 2000);
  } else {
    // Permanent failure
    log.status = 'failed';
    log.statusHistory.push({ status: 'failed', timestamp: new Date() });
    await log.save();

    await Campaign.findByIdAndUpdate(log.campaignId, {
      $inc: { 'stats.failed': 1 }
    });
    console.log(`[Retry Mechanism] Log ${log._id} permanently failed after 4 total attempts.`);
  }
}

module.exports = {
  launchCampaign,
  personalizeMessage,
  handleRetry
};
