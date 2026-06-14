require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { faker } = require('@faker-js/faker');

const User = require('../models/User');
const Customer = require('../models/Customer');
const Order = require('../models/Order');
const Segment = require('../models/Segment');
const Campaign = require('../models/Campaign');
const CommunicationLog = require('../models/CommunicationLog');
const segmentEngine = require('../services/segmentEngine');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/xenocrm';

const indianFirstNames = [
  'Aarav', 'Kabir', 'Vivaan', 'Aditya', 'Arjun', 'Sai', 'Reyansh', 'Krishna', 'Ishaan', 'Shaurya',
  'Ananya', 'Diya', 'Saanvi', 'Kiara', 'Myra', 'Aria', 'Riya', 'Priya', 'Rahul', 'Rohan',
  'Sneha', 'Pooja', 'Amit', 'Vikram', 'Neha', 'Rajesh', 'Sandeep', 'Siddharth', 'Divya', 'Karan',
  'Deepak', 'Vijay', 'Sunita', 'Anil', 'Sanjay', 'Manisha', 'Jyoti', 'Gaurav', 'Ravi', 'Preeti'
];

const indianLastNames = [
  'Sharma', 'Patel', 'Verma', 'Gupta', 'Mehta', 'Kumar', 'Singh', 'Joshi', 'Rao', 'Reddy',
  'Nair', 'Sen', 'Chatterjee', 'Iyer', 'Bhat', 'Shah', 'Choudhury', 'Das', 'Mishra', 'Trivedi',
  'Bannerjee', 'Gowda', 'Pillai', 'Saxena', 'Kapoor', 'Malhotra', 'Bhasin', 'Chawla', 'Deshmukh', 'Kulkarni'
];

const indianCities = [
  'Mumbai', 'Delhi', 'Bangalore', 'Hyderabad', 'Chennai', 'Kolkata', 'Pune', 'Ahmedabad', 'Jaipur', 'Gurgaon', 'Noida', 'Chandigarh'
];

const categories = ['Apparel', 'Electronics', 'Groceries', 'Beauty', 'Home Decor', 'Footwear'];
const productNames = {
  Apparel: ['Kurtis', 'Sari', 'Nehru Jacket', 'Cotton T-Shirt', 'Linen Trousers', 'Sherwani'],
  Electronics: ['Wireless Earbuds', 'Smart Watch', 'Power Bank', 'Bluetooth Speaker', 'Phone Case'],
  Groceries: ['Organic Basmati Rice', 'Cold Pressed Mustard Oil', 'Darjeeling Tea', 'Assorted Spices Box'],
  Beauty: ['Herbal Face Wash', 'Sandalwood Soap', 'Aloe Vera Gel', 'Coconut Hair Oil'],
  'Home Decor': ['Handwoven Cushion Cover', 'Scented Soy Candle', 'Copper Water Bottle', 'Ceramic Planter'],
  Footwear: ['Leather Juttis', 'Running Shoes', 'Casual Sneakers', 'Slip-on Sandals']
};

async function seed() {
  try {
    console.log('Connecting to database:', MONGODB_URI);
    await mongoose.connect(MONGODB_URI);
    console.log('Connected to MongoDB.');

    // Clear existing data
    console.log('Clearing existing collections...');
    await User.deleteMany({});
    await Customer.deleteMany({});
    await Order.deleteMany({});
    await Segment.deleteMany({});
    await Campaign.deleteMany({});
    await CommunicationLog.deleteMany({});
    console.log('Database cleared.');

    // 1. Create Default User
    console.log('Creating admin user...');
    const adminUser = new User({
      name: 'Xeno Admin',
      email: 'admin@xeno.com',
      password: 'password123' // Will be hashed in pre-save
    });
    await adminUser.save();
    console.log('Admin user created (email: admin@xeno.com, password: password123).');

    // 2. Create 500 customers
    console.log('Creating 500 customers...');
    const customers = [];
    const channels = ['whatsapp', 'sms', 'email', 'rcs'];

    for (let i = 0; i < 500; i++) {
      const firstName = indianFirstNames[Math.floor(Math.random() * indianFirstNames.length)];
      const lastName = indianLastNames[Math.floor(Math.random() * indianLastNames.length)];
      const name = `${firstName} ${lastName}`;
      const email = `${firstName.toLowerCase()}.${lastName.toLowerCase()}.${faker.number.int(9999)}@gmail.com`;
      const phone = `+91${faker.string.numeric(10)}`;
      const city = indianCities[Math.floor(Math.random() * indianCities.length)];
      const gender = Math.random() > 0.55 ? 'Female' : (Math.random() > 0.1 ? 'Male' : 'Other');
      
      const tags = [];
      if (Math.random() > 0.7) tags.push('VIP');
      if (Math.random() > 0.8) tags.push('New shopper');
      if (Math.random() > 0.85) tags.push('Cart abandoner');
      if (Math.random() > 0.75) tags.push('Sale buyer');

      // Dates
      const createdAt = faker.date.between({ from: '2025-01-01', to: '2026-05-01' });

      customers.push({
        name,
        email,
        phone,
        city,
        gender,
        tags,
        totalSpend: 0,
        orderCount: 0,
        preferredChannel: channels[Math.floor(Math.random() * channels.length)],
        createdAt
      });
    }

    const savedCustomers = await Customer.insertMany(customers);
    console.log(`Saved ${savedCustomers.length} customers.`);

    // 3. Create 1500 orders
    console.log('Creating 1500 orders...');
    const orders = [];
    
    // Track stats for customer updates
    const customerStats = {};
    savedCustomers.forEach(c => {
      customerStats[c._id] = {
        totalSpend: 0,
        orderCount: 0,
        orders: [],
        categories: new Set()
      };
    });

    for (let i = 0; i < 1500; i++) {
      // Pick random customer
      const customer = savedCustomers[Math.floor(Math.random() * savedCustomers.length)];
      const customerId = customer._id;
      
      // Determine items in order
      const numItems = Math.floor(Math.random() * 3) + 1; // 1 to 3 items
      const items = [];
      let orderValue = 0;

      for (let j = 0; j < numItems; j++) {
        const category = categories[Math.floor(Math.random() * categories.length)];
        const productList = productNames[category];
        const productName = productList[Math.floor(Math.random() * productList.length)];
        
        let price = 0;
        if (category === 'Electronics') price = faker.number.int({ min: 1000, max: 8000 });
        else if (category === 'Apparel') price = faker.number.int({ min: 800, max: 4000 });
        else price = faker.number.int({ min: 150, max: 1500 });
        
        const qty = Math.floor(Math.random() * 2) + 1; // 1 or 2
        
        items.push({
          name: productName,
          category,
          price,
          qty
        });
        orderValue += price * qty;
        customerStats[customerId].categories.add(category);
      }

      // Order created Date must be after Customer signup date
      const createdAt = faker.date.between({ from: customer.createdAt, to: new Date() });
      const channel = Math.random() > 0.4 ? 'online' : (Math.random() > 0.5 ? 'in-store' : 'app');

      orders.push({
        customerId,
        orderValue,
        items,
        status: 'completed',
        channel,
        createdAt
      });

      // Update customer stats accumulator
      customerStats[customerId].totalSpend += orderValue;
      customerStats[customerId].orderCount += 1;
      customerStats[customerId].orders.push(createdAt);
    }

    const savedOrders = await Order.insertMany(orders);
    console.log(`Saved ${savedOrders.length} orders.`);

    // 4. Update Customer aggregates
    console.log('Aggregating customer order stats with Intelligence metrics...');
    const bulkOps = Object.keys(customerStats).map(customerId => {
      const stats = customerStats[customerId];
      const sortedDates = stats.orders.sort((a, b) => a - b);
      const orderCount = stats.orderCount;
      const totalSpend = stats.totalSpend;
      const lastOrderDate = sortedDates.length > 0 ? sortedDates[sortedDates.length - 1] : null;

      // 1. Calculate Recency in Days
      let recencyDays = 999;
      if (lastOrderDate) {
        const diffTime = Math.abs(new Date() - lastOrderDate);
        recencyDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      }

      // 2. Engagement score, Open Rate, Click Rate
      let openRate = Math.floor(Math.random() * 30) + 40; // 40-70 default
      let clickRate = Math.floor(Math.random() * 20) + 10; // 10-30 default
      if (orderCount > 4) {
        openRate += 20;
        clickRate += 15;
      }
      if (recencyDays < 30) {
        openRate += 10;
        clickRate += 10;
      } else if (recencyDays > 120) {
        openRate -= 25;
        clickRate -= 15;
      }
      openRate = Math.max(5, Math.min(100, openRate));
      clickRate = Math.max(2, Math.min(100, clickRate));
      const engagementScore = Math.floor((openRate * 0.6) + (clickRate * 0.4));

      // 3. Health metrics
      let healthScore = 100 - (recencyDays * 0.4);
      if (orderCount > 3) healthScore += 15;
      if (totalSpend > 5000) healthScore += 10;
      healthScore = Math.max(5, Math.min(100, Math.floor(healthScore)));

      let churnRisk = Math.floor(recencyDays * 0.8);
      if (engagementScore > 70) churnRisk -= 15;
      churnRisk = Math.max(0, Math.min(100, churnRisk));

      let conversionProbability = Math.floor((healthScore * 0.6) + (engagementScore * 0.4));
      if (churnRisk > 70) conversionProbability -= 30;
      conversionProbability = Math.max(0, Math.min(100, conversionProbability));

      const multiplier = orderCount > 5 ? 2.5 : (orderCount > 2 ? 1.8 : 1.3);
      const ltvEstimate = Math.floor(totalSpend * multiplier + (Math.random() * 1500));

      // 4. Smart Channel Recommendation
      let smartChannelRecommendation = 'email';
      if (engagementScore > 65 && totalSpend > 6000) {
        smartChannelRecommendation = 'whatsapp';
      } else if (engagementScore > 50) {
        smartChannelRecommendation = Math.random() > 0.5 ? 'whatsapp' : 'rcs';
      } else if (engagementScore > 35) {
        smartChannelRecommendation = Math.random() > 0.5 ? 'sms' : 'email';
      } else {
        smartChannelRecommendation = 'email';
      }

      // 5. Intelligence Tags
      let intelligenceTag = 'New';
      if (totalSpend > 10000) {
        intelligenceTag = 'VIP';
      } else if (totalSpend > 5000 && recencyDays < 60) {
        intelligenceTag = 'High Value';
      } else if (recencyDays > 90) {
        intelligenceTag = 'Dormant';
      } else if (recencyDays > 60 && churnRisk > 60) {
        intelligenceTag = 'Potential Churn';
      } else if (recencyDays > 45) {
        intelligenceTag = 'At Risk';
      } else if (orderCount > 3) {
        intelligenceTag = 'Loyal';
      }

      return {
        updateOne: {
          filter: { _id: customerId },
          update: {
            $set: {
              totalSpend,
              orderCount,
              firstOrderDate: sortedDates.length > 0 ? sortedDates[0] : null,
              lastOrderDate,
              purchasedCategories: Array.from(stats.categories),
              engagementScore,
              openRate,
              clickRate,
              healthScore,
              conversionProbability,
              churnRisk,
              ltvEstimate,
              smartChannelRecommendation,
              intelligenceTag
            }
          }
        }
      };
    });

    await Customer.bulkWrite(bulkOps);
    console.log('Customer aggregates successfully updated.');

    // 5. Create 5 Segments (will run the Segment pre-save hooks)
    console.log('Creating 5 pre-built segments...');
    
    // We import segmentEngine here to build count preview
    const segmentData = [
      {
        name: 'High Value Customers',
        description: 'Customers who spent more than ₹7,000 in total',
        rules: {
          operator: 'AND',
          conditions: [
            { field: 'totalSpend', operator: 'gt', value: 7000 }
          ]
        }
      },
      {
        name: 'At Risk Shoppers',
        description: 'Customers who haven\'t placed an order in the last 60 days',
        rules: {
          operator: 'AND',
          conditions: [
            { field: 'lastOrderDate', operator: 'lt', value: '60days' }
          ]
        }
      },
      {
        name: 'New Shoppers',
        description: 'Customers who registered in the last 30 days',
        rules: {
          operator: 'AND',
          conditions: [
            { field: 'createdAt', operator: 'gt', value: '30days' }
          ]
        }
      },
      {
        name: 'Repeat Buyers',
        description: 'Customers with 3 or more orders in total',
        rules: {
          operator: 'AND',
          conditions: [
            { field: 'orderCount', operator: 'gt', value: 2 }
          ]
        }
      },
      {
        name: 'Dormant VIPs',
        description: 'VIP tagged customers who haven\'t purchased in 90 days',
        rules: {
          operator: 'AND',
          conditions: [
            { field: 'tags', operator: 'contains', value: 'VIP' },
            { field: 'lastOrderDate', operator: 'lt', value: '90days' }
          ]
        }
      }
    ];

    const savedSegments = [];
    for (const seg of segmentData) {
      const segment = new Segment(seg);
      // Wait for segment to save, which runs pre-save count
      await segment.save();
      savedSegments.push(segment);
      console.log(`Segment "${segment.name}" created. Calculated audience size: ${segment.audienceSize}`);
    }

    // 6. Create 3 Campaigns
    console.log('Creating 3 sample campaigns...');
    const campaignData = [
      {
        name: 'Diwali High Spenders Blast',
        segmentId: savedSegments[0]._id, // High Value
        channel: 'whatsapp',
        messageTemplate: 'Hey {{name}}, ready to celebrate Diwali? 🪔 As one of our top shoppers, enjoy an exclusive 25% off storewide. Use coupon: FESTIVE25. Shop now!',
        status: 'draft',
        stats: {
          total: savedSegments[0].audienceSize,
          sent: 0,
          delivered: 0,
          failed: 0,
          opened: 0,
          read: 0,
          clicked: 0,
          converted: 0,
          revenue: 0
        }
      },
      {
        name: 'We Miss You Sale',
        segmentId: savedSegments[1]._id, // At Risk
        channel: 'email',
        messageTemplate: 'Hey {{name}}, we miss you! ❤️ We noticed you haven\'t shopped from us lately. Here is a special 15% discount code: MISSYOU15. Check out our new arrivals!',
        status: 'completed',
        stats: {
          total: savedSegments[1].audienceSize,
          sent: savedSegments[1].audienceSize,
          delivered: Math.floor(savedSegments[1].audienceSize * 0.90),
          failed: Math.floor(savedSegments[1].audienceSize * 0.10),
          opened: Math.floor(savedSegments[1].audienceSize * 0.55),
          read: Math.floor(savedSegments[1].audienceSize * 0.45),
          clicked: Math.floor(savedSegments[1].audienceSize * 0.15),
          converted: Math.floor(savedSegments[1].audienceSize * 0.04),
          revenue: Math.floor(savedSegments[1].audienceSize * 0.04) * 1650
        }
      },
      {
        name: 'RCS Repeat Buyers Exclusive',
        segmentId: savedSegments[3]._id, // Repeat Buyers
        channel: 'rcs',
        messageTemplate: 'Hey {{name}}, you ordered {{orderCount}} times from us! 🌟 We wanted to say thanks with early access to our Summer Collection. Check it out before anyone else!',
        status: 'running',
        stats: {
          total: savedSegments[3].audienceSize,
          sent: Math.floor(savedSegments[3].audienceSize * 0.8),
          delivered: Math.floor(savedSegments[3].audienceSize * 0.72),
          failed: Math.floor(savedSegments[3].audienceSize * 0.08),
          opened: Math.floor(savedSegments[3].audienceSize * 0.45),
          read: Math.floor(savedSegments[3].audienceSize * 0.40),
          clicked: Math.floor(savedSegments[3].audienceSize * 0.12),
          converted: Math.floor(savedSegments[3].audienceSize * 0.03),
          revenue: Math.floor(savedSegments[3].audienceSize * 0.03) * 1920
        }
      }
    ];

    const savedCampaigns = await Campaign.insertMany(campaignData);
    console.log(`Campaigns created: ${savedCampaigns.map(c => c.name).join(', ')}`);

    // Create some logs for the completed/running campaigns to make dashboard look realistic
    console.log('Generating dummy communication logs...');
    const logs = [];
    
    // Completed Campaign Logs (We Miss You Sale)
    const atRiskCampaign = savedCampaigns[1];
    const atRiskCustomers = await Customer.find(segmentEngine.buildQuery(savedSegments[1].rules)).limit(20);
    
    atRiskCustomers.forEach((c, idx) => {
      const recipient = c.email;
      const messageText = atRiskCampaign.messageTemplate
        .replace('{{name}}', c.name)
        .replace('{{orderCount}}', String(c.orderCount));
      
      let status = 'delivered';
      if (idx === 0 || idx === 1) status = 'failed';
      else if (idx % 4 === 0) status = 'converted';
      else if (idx % 3 === 0) status = 'clicked';
      else if (idx % 2 === 0) status = 'read';

      const statusHistory = [{ status: 'queued', timestamp: atRiskCampaign.createdAt }];
      if (status !== 'failed') {
        statusHistory.push({ status: 'sent', timestamp: atRiskCampaign.createdAt });
        statusHistory.push({ status: 'delivered', timestamp: new Date(atRiskCampaign.createdAt.getTime() + 1000) });
        if (['opened', 'read', 'clicked', 'converted'].includes(status) || idx % 2 === 0) {
          statusHistory.push({ status: 'opened', timestamp: new Date(atRiskCampaign.createdAt.getTime() + 5000) });
        }
        if (['read', 'clicked', 'converted'].includes(status)) {
          statusHistory.push({ status: 'read', timestamp: new Date(atRiskCampaign.createdAt.getTime() + 10000) });
        }
        if (['clicked', 'converted'].includes(status)) {
          statusHistory.push({ status: 'clicked', timestamp: new Date(atRiskCampaign.createdAt.getTime() + 20000) });
        }
        if (status === 'converted') {
          statusHistory.push({ status: 'converted', timestamp: new Date(atRiskCampaign.createdAt.getTime() + 40000) });
        }
      } else {
        statusHistory.push({ status: 'failed', timestamp: atRiskCampaign.createdAt });
      }

      logs.push({
        campaignId: atRiskCampaign._id,
        customerId: c._id,
        channel: atRiskCampaign.channel,
        recipient,
        messageText,
        status,
        statusHistory,
        createdAt: atRiskCampaign.createdAt
      });
    });

    await CommunicationLog.insertMany(logs);
    console.log(`Dummy communication logs populated.`);

    console.log('Database seeding finished successfully!');
    process.exit(0);
  } catch (err) {
    console.error('Error seeding database:', err);
    process.exit(1);
  }
}

seed();
