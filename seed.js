// seed.js - demo data (runs only once, when the settings table is empty)
const bcrypt = require('bcryptjs');

const PERMISSIONS = ['customers', 'restaurants', 'delivery', 'orders', 'commission', 'settlements', 'refunds',
  'cities', 'charges', 'coupons', 'ads', 'complaints', 'analytics', 'fraud', 'roles'];

const RESTAURANTS = [
  { name: 'Biryani Blues', cuisine: 'Biryani, Hyderabadi, Mughlai', emoji: '🍛', lat: 17.4399, lng: 78.4983, address: 'Paradise Circle, Secunderabad',
    pure: 0, prep: 25, free: 499, comm: 20, desc: 'Authentic Hyderabadi dum biryani cooked on slow flame.', offer: ['15% OFF up to ₹75', 15, 75, 299],
    items: [
      ['Hyderabadi Chicken Dum Biryani', 'Slow-cooked basmati rice with spicy chicken', 280, 0, 'Biryani', 'lunch,dinner', 1],
      ['Veg Dum Biryani', 'Fragrant rice with mixed vegetables', 220, 1, 'Biryani', 'lunch,dinner', 0],
      ['Mutton Biryani', 'Tender mutton pieces in rich masala', 340, 0, 'Biryani', 'lunch,dinner', 0],
      ['Egg Biryani', 'Boiled eggs layered with masala rice', 190, 0, 'Biryani', 'lunch,dinner', 0],
      ['Chicken 65', 'Crispy spicy fried chicken', 220, 0, 'Starters', 'snacks,dinner', 1],
      ['Mirchi ka Salan', 'Tangy peanut-sesame chilli gravy', 90, 1, 'Sides', 'lunch,dinner', 0],
      ['Double ka Meetha', 'Classic Hyderabadi bread pudding', 110, 1, 'Desserts', 'lunch,dinner,snacks', 0],
    ] },
  { name: 'Pizza Palace', cuisine: 'Pizza, Italian, Fast Food', emoji: '🍕', lat: 17.4486, lng: 78.3908, address: 'Madhapur Main Road',
    pure: 0, prep: 22, free: 549, comm: 22, desc: 'Hand-tossed pizzas with loads of cheese.', offer: ['20% OFF up to ₹100', 20, 100, 349],
    items: [
      ['Margherita Pizza', 'Cheese and tomato classic', 199, 1, 'Pizza', 'lunch,dinner,snacks', 1],
      ['Farmhouse Pizza', 'Capsicum, onion, mushroom, corn', 289, 1, 'Pizza', 'lunch,dinner', 0],
      ['Chicken Tikka Pizza', 'Tandoori chicken with onions', 329, 0, 'Pizza', 'lunch,dinner', 1],
      ['Pepperoni Pizza', 'Spicy pepperoni and mozzarella', 349, 0, 'Pizza', 'lunch,dinner', 0],
      ['Garlic Bread', 'Buttery toasted garlic bread', 119, 1, 'Sides', 'snacks,dinner', 0],
      ['Pasta Alfredo', 'Creamy white sauce penne', 249, 1, 'Pasta', 'lunch,dinner', 0],
      ['Choco Lava Cake', 'Molten chocolate centre', 99, 1, 'Desserts', 'snacks,dinner', 0],
    ] },
  { name: 'Burger Barn', cuisine: 'Burgers, Fast Food, Beverages', emoji: '🍔', lat: 17.4401, lng: 78.3489, address: 'Gachibowli Junction',
    pure: 0, prep: 15, free: 399, comm: 18, desc: 'Juicy burgers, crispy fries and thick shakes.', offer: null,
    items: [
      ['Aloo Tikki Burger', 'Crispy potato patty with mint mayo', 99, 1, 'Burgers', 'lunch,snacks,dinner', 1],
      ['Crispy Chicken Burger', 'Fried chicken fillet, lettuce, mayo', 169, 0, 'Burgers', 'lunch,snacks,dinner', 1],
      ['Double Cheese Burger', 'Two patties, double cheese', 219, 0, 'Burgers', 'lunch,dinner', 0],
      ['Cheese Fries', 'Fries loaded with cheese sauce', 129, 1, 'Sides', 'snacks', 0],
      ['Peri Peri Fries', 'Spicy peri peri seasoning', 109, 1, 'Sides', 'snacks', 0],
      ['Chocolate Shake', 'Thick chocolate milkshake', 139, 1, 'Beverages', 'snacks,dinner', 0],
      ['Cold Coffee', 'Creamy iced coffee', 119, 1, 'Beverages', 'breakfast,snacks', 0],
    ] },
  { name: 'Dosa Corner', cuisine: 'South Indian, Breakfast, Tiffins', emoji: '🥞', lat: 17.4375, lng: 78.4483, address: 'Ameerpet Metro Station',
    pure: 1, prep: 15, free: 299, comm: 15, desc: 'Crispy dosas and fluffy idlis since 1998. Pure veg.', offer: ['10% OFF up to ₹40', 10, 40, 199],
    items: [
      ['Masala Dosa', 'Crispy dosa with potato masala', 90, 1, 'Dosa', 'breakfast,lunch,dinner', 1],
      ['Ghee Podi Dosa', 'Dosa with spicy podi and ghee', 110, 1, 'Dosa', 'breakfast,lunch,dinner', 0],
      ['Idli Sambar (3 pcs)', 'Soft idlis with sambar and chutney', 70, 1, 'Tiffins', 'breakfast', 1],
      ['Medu Vada (2 pcs)', 'Crunchy lentil doughnuts', 60, 1, 'Tiffins', 'breakfast,snacks', 0],
      ['Pongal', 'Ghee pongal with sambar', 80, 1, 'Tiffins', 'breakfast', 0],
      ['Mysore Bonda (4 pcs)', 'Fluffy deep-fried bondas', 70, 1, 'Snacks', 'snacks', 0],
      ['Filter Coffee', 'Authentic South Indian coffee', 40, 1, 'Beverages', 'breakfast,snacks', 0],
    ] },
  { name: 'Dragon Wok', cuisine: 'Chinese, Asian, Momos', emoji: '🥡', lat: 17.4948, lng: 78.3996, address: 'KPHB Colony, Kukatpally',
    pure: 0, prep: 25, free: 449, comm: 20, desc: 'Indo-Chinese favourites cooked on high flame.', offer: ['25% OFF up to ₹120', 25, 120, 399],
    items: [
      ['Veg Hakka Noodles', 'Wok-tossed noodles with veggies', 150, 1, 'Noodles & Rice', 'lunch,dinner', 1],
      ['Chicken Fried Rice', 'Egg and chicken fried rice', 190, 0, 'Noodles & Rice', 'lunch,dinner', 0],
      ['Schezwan Noodles', 'Fiery schezwan sauce noodles', 170, 1, 'Noodles & Rice', 'lunch,dinner', 0],
      ['Gobi Manchurian', 'Crispy cauliflower in Manchurian sauce', 160, 1, 'Starters', 'snacks,dinner', 0],
      ['Chilli Chicken', 'Spicy chicken with capsicum', 220, 0, 'Starters', 'snacks,dinner', 1],
      ['Chicken Momos (8 pcs)', 'Steamed chicken dumplings', 140, 0, 'Momos', 'snacks', 0],
      ['Veg Manchow Soup', 'Hot and spicy soup with crispy noodles', 110, 1, 'Soups', 'dinner', 0],
    ] },
  { name: 'Punjabi Tadka', cuisine: 'North Indian, Punjabi, Tandoori', emoji: '🍲', lat: 17.4326, lng: 78.4071, address: 'Road No. 36, Jubilee Hills',
    pure: 0, prep: 30, free: 599, comm: 22, desc: 'Rich gravies and tandoor-fresh breads.', offer: null,
    items: [
      ['Butter Chicken', 'Creamy tomato gravy with tandoori chicken', 310, 0, 'Main Course', 'lunch,dinner', 1],
      ['Paneer Butter Masala', 'Paneer in rich buttery gravy', 250, 1, 'Main Course', 'lunch,dinner', 1],
      ['Dal Makhani', 'Slow-cooked black lentils', 200, 1, 'Main Course', 'lunch,dinner', 0],
      ['Chicken Tikka', 'Smoky tandoori chicken pieces', 280, 0, 'Starters', 'snacks,dinner', 0],
      ['Butter Naan', 'Soft tandoor-baked naan', 45, 1, 'Breads', 'lunch,dinner', 0],
      ['Tandoori Roti', 'Whole wheat roti from tandoor', 25, 1, 'Breads', 'lunch,dinner', 0],
      ['Sweet Lassi', 'Thick chilled punjabi lassi', 90, 1, 'Beverages', 'lunch,snacks', 0],
      ['Gulab Jamun (2 pcs)', 'Warm syrup-soaked dumplings', 80, 1, 'Desserts', 'lunch,dinner', 0],
    ] },
  { name: 'Chai & Bites', cuisine: 'Cafe, Breakfast, Snacks', emoji: '☕', lat: 17.4126, lng: 78.4482, address: 'Road No. 12, Banjara Hills',
    pure: 1, prep: 12, free: 299, comm: 15, desc: 'Cosy cafe for chai, breakfast and evening snacks. Pure veg.', offer: ['Flat 10% OFF', 10, 50, 149],
    items: [
      ['Masala Chai', 'Kadak ginger-cardamom chai', 40, 1, 'Beverages', 'breakfast,snacks', 1],
      ['Bun Maska', 'Soft bun with butter, served with chai', 60, 1, 'Breakfast', 'breakfast,snacks', 0],
      ['Aloo Paratha', 'Stuffed paratha with curd and pickle', 110, 1, 'Breakfast', 'breakfast,lunch', 1],
      ['Poha', 'Maharashtrian kanda poha', 60, 1, 'Breakfast', 'breakfast', 0],
      ['Veg Sandwich', 'Grilled sandwich with veggies and cheese', 120, 1, 'Snacks', 'breakfast,snacks', 0],
      ['Samosa (2 pcs)', 'Crispy potato samosas with chutney', 50, 1, 'Snacks', 'snacks', 0],
      ['Paneer Puff', 'Flaky puff with spicy paneer filling', 70, 1, 'Snacks', 'snacks', 0],
    ] },
  { name: 'Kebab Kingdom', cuisine: 'Mughlai, Kebabs, Biryani', emoji: '🍢', lat: 17.3616, lng: 78.4747, address: 'Near Charminar, Old City',
    pure: 0, prep: 30, free: 0, comm: 20, desc: 'Charcoal-grilled kebabs and Old City specials.', offer: ['₹60 OFF above ₹499', 12, 60, 499],
    items: [
      ['Chicken Seekh Kebab', 'Minced chicken skewers grilled on charcoal', 260, 0, 'Kebabs', 'snacks,dinner', 1],
      ['Mutton Shammi Kebab', 'Soft lentil and mutton patties', 320, 0, 'Kebabs', 'snacks,dinner', 0],
      ['Malai Tikka', 'Creamy marinated chicken tikka', 280, 0, 'Kebabs', 'snacks,dinner', 0],
      ['Paneer Tikka', 'Charred paneer cubes with peppers', 240, 1, 'Kebabs', 'snacks,dinner', 0],
      ['Chicken Haleem', 'Slow-cooked wheat and meat porridge', 240, 0, 'Main Course', 'lunch,dinner', 1],
      ['Rumali Roti', 'Thin handkerchief bread', 30, 1, 'Breads', 'lunch,dinner', 0],
      ['Sheer Khurma', 'Vermicelli dessert with dates and nuts', 120, 1, 'Desserts', 'lunch,dinner', 0],
    ] },
  { name: 'Sweet Tooth Cafe', cuisine: 'Desserts, Bakery, Beverages', emoji: '🍰', lat: 17.4435, lng: 78.3772, address: 'Inorbit Mall Road, Hitech City',
    pure: 0, prep: 15, free: 349, comm: 20, desc: 'Cakes, waffles, shakes and everything sweet.', offer: ['10% OFF up to ₹50', 10, 50, 249],
    items: [
      ['Chocolate Truffle Pastry', 'Rich dark chocolate pastry', 130, 1, 'Desserts', 'snacks,dinner', 1],
      ['Red Velvet Cake Slice', 'Cream cheese frosted red velvet', 150, 1, 'Desserts', 'snacks,dinner', 0],
      ['Brownie with Ice Cream', 'Warm fudgy brownie, vanilla scoop', 180, 1, 'Desserts', 'snacks,dinner', 1],
      ['Nutella Waffle', 'Belgian waffle with Nutella', 160, 1, 'Desserts', 'breakfast,snacks', 0],
      ['Oreo Shake', 'Thick Oreo milkshake', 160, 1, 'Beverages', 'snacks', 0],
      ['Cold Coffee', 'Frothy iced coffee', 130, 1, 'Beverages', 'breakfast,snacks', 0],
      ['Veg Club Sandwich', 'Triple-decker sandwich with fries', 170, 1, 'Snacks', 'lunch,snacks', 0],
    ] },
  { name: 'Green Bowl', cuisine: 'Healthy, Salads, Continental', emoji: '🥗', lat: 17.4600, lng: 78.3648, address: 'Kondapur Main Road',
    pure: 1, prep: 18, free: 399, comm: 18, desc: 'Fresh bowls, wraps and smoothies. Pure veg.', offer: ['15% OFF up to ₹60', 15, 60, 299],
    items: [
      ['Quinoa Salad Bowl', 'Quinoa, veggies and lemon dressing', 240, 1, 'Bowls', 'lunch,dinner', 1],
      ['Veg Buddha Bowl', 'Brown rice, hummus, roasted veggies', 260, 1, 'Bowls', 'lunch,dinner', 0],
      ['Paneer Tikka Wrap', 'Whole wheat wrap with paneer tikka', 190, 1, 'Wraps', 'lunch,snacks,dinner', 0],
      ['Avocado Toast', 'Sourdough with smashed avocado', 210, 1, 'Breakfast', 'breakfast', 0],
      ['Oats Fruit Bowl', 'Overnight oats with seasonal fruit', 160, 1, 'Breakfast', 'breakfast', 0],
      ['Fresh Fruit Juice', 'Cold-pressed seasonal juice', 110, 1, 'Beverages', 'breakfast,snacks', 0],
      ['Berry Smoothie', 'Mixed berries with yoghurt', 150, 1, 'Beverages', 'breakfast,snacks', 0],
    ] },
];

const ADDONS = {
  Biryani: [['Extra Raita', 30], ['Boiled Egg', 20], ['Extra Gravy', 40]],
  Pizza: [['Extra Cheese', 40], ['Jalapeños', 25], ['Olives', 30]],
  Burgers: [['Extra Patty', 60], ['Cheese Slice', 20]],
  Dosa: [['Extra Ghee', 15], ['Cheese', 25]],
  Kebabs: [['Mint Chutney', 10], ['Extra Onion Rings', 15]],
  Bowls: [['Extra Hummus', 30], ['Grilled Paneer', 50]],
  Beverages: [['Extra Shot', 25]],
};

const AREAS_NOTE = 'Hyderabad';

module.exports = function seed(db) {
  if (db.prepare('SELECT COUNT(*) c FROM settings').get().c > 0) return;

  const r2 = (n) => Math.round(n * 100) / 100;
  const fmt = (d) => d.toISOString().slice(0, 19).replace('T', ' ');
  const hash = (p) => bcrypt.hashSync(p, 8);
  let seedState = 20260101;
  const rnd = () => ((seedState = (seedState * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const pick = (a) => a[Math.floor(rnd() * a.length)];

  db.transaction(() => {
    // ---- settings ----
    const S = {
      platform_name: 'FoodExpress', platform_fee: 5, default_commission: 20, enforce_hours: 0,
      partner_base_pay: 25, partner_per_km_pay: 7, partner_max_active: 2,
      cod_max: 3000, max_delivery_km: 12,
      loyalty_earn_per: 10, loyalty_point_value: 0.5, loyalty_max_pct: 20,
      auto_reject_minutes: 30, fraud_cancel_limit: 3, fraud_cod_new_user_limit: 1500,
      support_phone: '1800-123-4567', support_email: 'support@foodexpress.example',
      gstin: '36ABCDE1234F1Z5', company_name: 'FoodExpress Technologies Pvt Ltd',
    };
    const insS = db.prepare('INSERT INTO settings (key,value) VALUES (?,?)');
    for (const k of Object.keys(S)) insS.run(k, String(S[k]));

    // ---- cities ----
    db.prepare('INSERT INTO cities (name,lat,lng,radius_km,active,base_fee,per_km_fee,free_above) VALUES (?,?,?,?,?,?,?,?)')
      .run('Hyderabad', 17.385, 78.4867, 40, 1, 20, 6, 0);
    db.prepare('INSERT INTO cities (name,lat,lng,radius_km,active,base_fee,per_km_fee,free_above) VALUES (?,?,?,?,?,?,?,?)')
      .run('Bengaluru (coming soon)', 12.9716, 77.5946, 30, 0, 25, 7, 0);

    // ---- roles + admin users ----
    const insRole = db.prepare('INSERT INTO admin_roles (name,permissions) VALUES (?,?)');
    const superRole = insRole.run('Super Admin', JSON.stringify(['*'])).lastInsertRowid;
    const supportRole = insRole.run('Support Manager', JSON.stringify(['customers', 'complaints', 'refunds', 'orders'])).lastInsertRowid;
    insRole.run('Finance Manager', JSON.stringify(['commission', 'settlements', 'refunds', 'analytics']));
    const insU = db.prepare('INSERT INTO users (name,phone,email,password,role,admin_role_id,wallet,loyalty_points,last_lat,last_lng,last_address,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
    insU.run('Super Admin', '9999999999', 'admin@foodexpress.com', hash('admin123'), 'admin', superRole, 0, 0, null, null, null, fmt(new Date(Date.now() - 40 * 86400000)));
    insU.run('Support Agent', '9999999998', 'support@foodexpress.com', hash('support123'), 'admin', supportRole, 0, 0, null, null, null, fmt(new Date(Date.now() - 40 * 86400000)));

    // ---- customers ----
    const custIds = [];
    const demo = insU.run('Demo Customer', '9000000001', 'demo@foodexpress.com', hash('demo123'), 'customer', null, 500, 120, 17.4486, 78.3908, 'Madhapur, Hyderabad', fmt(new Date(Date.now() - 35 * 86400000)));
    const demoId = Number(demo.lastInsertRowid);
    custIds.push(demoId);
    ['Aarav Sharma', 'Diya Reddy', 'Rohan Verma', 'Sneha Rao', 'Kiran Kumar', 'Meera Iyer', 'Vikram Singh', 'Anjali Nair'].forEach((n, i) => {
      const id = insU.run(n, '90001000' + String(10 + i), null, null, 'customer', null, 0, 0, null, null, null, fmt(new Date(Date.now() - (30 - i * 3) * 86400000))).lastInsertRowid;
      custIds.push(Number(id));
    });

    // ---- delivery partners ----
    const insDP = db.prepare('INSERT INTO delivery_profiles (user_id,vehicle_type,vehicle_no,city_id,kyc_status,aadhaar_last4,pan_no,dl_no,is_online,lat,lng,payout_upi) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
    const p1 = Number(insU.run('Ravi Kumar', '9000000002', 'ravi@foodexpress.com', hash('delivery123'), 'delivery', null, 0, 0, null, null, null, fmt(new Date(Date.now() - 34 * 86400000))).lastInsertRowid);
    insDP.run(p1, 'Bike', 'TS09AB1234', 1, 'approved', '4321', 'ABCDE1234F', 'TS0920190012345', 0, 17.4486, 78.3908, 'ravi@upi');
    const p2 = Number(insU.run('Suresh Babu', '9000000003', 'suresh@foodexpress.com', hash('delivery123'), 'delivery', null, 0, 0, null, null, null, fmt(new Date(Date.now() - 2 * 86400000))).lastInsertRowid);
    insDP.run(p2, 'Scooter', 'TS10CD5678', 1, 'pending', '8765', 'PQRSX5678L', 'TS1020200054321', 0, null, null, null);
    const p3 = Number(insU.run('Imran Khan', '9000000004', 'imran@foodexpress.com', hash('delivery123'), 'delivery', null, 0, 0, null, null, null, fmt(new Date(Date.now() - 20 * 86400000))).lastInsertRowid);
    insDP.run(p3, 'Bike', 'TS08EF9012', 1, 'approved', '1122', 'LMNOP1234Q', 'TS0820180098765', 0, 17.4126, 78.4482, 'imran@upi');

    // ---- restaurants + menu ----
    const insR = db.prepare(`INSERT INTO restaurants (owner_id,name,cuisine,description,address,phone,lat,lng,city_id,emoji,pure_veg,status,prep_time,gst_no,fssai_no,commission_pct,free_delivery_above,tables_count,created_at)
      VALUES (?,?,?,?,?,?,?,?,1,?,?,?,?,?,?,?,?,?,?)`);
    const insM = db.prepare('INSERT INTO menu_items (restaurant_id,name,description,price,veg,category,meal_types,bestseller) VALUES (?,?,?,?,?,?,?,?)');
    const insA = db.prepare('INSERT INTO addons (item_id,name,price) VALUES (?,?,?)');
    const insO = db.prepare('INSERT INTO offers (restaurant_id,title,discount_pct,max_discount,min_order) VALUES (?,?,?,?,?)');
    const restIds = [];
    RESTAURANTS.forEach((r, i) => {
      const ownerId = Number(insU.run(r.name + ' Owner', '91000000' + String(i + 1).padStart(2, '0'), `owner${i + 1}@foodexpress.com`, hash('partner123'), 'restaurant', null, 0, 0, null, null, null, fmt(new Date(Date.now() - 38 * 86400000))).lastInsertRowid);
      const rid = Number(insR.run(ownerId, r.name, r.cuisine, r.desc, r.address, '040-2345' + String(1000 + i), r.lat, r.lng, r.emoji, r.pure, 'approved', r.prep,
        '36AAAC' + String(1000 + i) + 'A1Z' + (i + 1), '1' + String(2000000000000 + i * 111), r.comm, r.free, 8 + i, fmt(new Date(Date.now() - 37 * 86400000))).lastInsertRowid);
      restIds.push(rid);
      if (r.offer) insO.run(rid, r.offer[0], r.offer[1], r.offer[2], r.offer[3]);
      for (const it of r.items) {
        const iid = Number(insM.run(rid, it[0], it[1], it[2], it[3], it[4], it[5], it[6]).lastInsertRowid);
        for (const a of (ADDONS[it[4]] || [])) insA.run(iid, a[0], a[1]);
      }
    });

    // one pending restaurant so the admin has something to approve
    const pendOwner = Number(insU.run('Spice Route Owner', '9100000011', 'owner11@foodexpress.com', hash('partner123'), 'restaurant', null, 0, 0, null, null, null, fmt(new Date(Date.now() - 86400000))).lastInsertRowid);
    const pendRid = Number(insR.run(pendOwner, 'Spice Route Kitchen', 'Andhra, Biryani', 'Fiery Andhra meals and curries.', 'Kothapet, Hyderabad', '040-23459999', 17.3688, 78.5247, '🌶️', 0, 'pending', 25,
      '36AAAC9999A1Z9', '12345678901234', 20, 0, 6, fmt(new Date(Date.now() - 86400000))).lastInsertRowid);
    insM.run(pendRid, 'Andhra Chicken Curry Meal', 'Spicy chicken curry with rice', 230, 0, 'Meals', 'lunch,dinner', 0);

    // ---- coupons ----
    const insC = db.prepare('INSERT INTO coupons (code,description,type,value,min_order,max_discount,usage_limit,per_user_limit,first_order_only,membership_only,expires_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
    const exp = fmt(new Date(Date.now() + 120 * 86400000));
    insC.run('WELCOME50', 'Flat ₹50 off on your first order', 'flat', 50, 199, 0, 0, 1, 1, 0, exp);
    insC.run('SAVE20', '20% off up to ₹100 on orders above ₹299', 'percent', 20, 299, 100, 0, 5, 0, 0, exp);
    insC.run('FREEDEL', 'Free delivery on orders above ₹249', 'free_delivery', 0, 249, 0, 0, 5, 0, 0, exp);
    insC.run('BIGFEAST', 'Flat ₹150 off on orders above ₹799', 'flat', 150, 799, 0, 0, 3, 0, 0, exp);
    insC.run('GOLD25', '25% off up to ₹150 (Gold members only)', 'percent', 25, 399, 150, 0, 10, 0, 1, exp);

    // ---- ads ----
    const insAd = db.prepare('INSERT INTO ads (title,subtitle,emoji,color,restaurant_id,placement) VALUES (?,?,?,?,?,?)');
    insAd.run('Biryani Festival', 'Flat 15% off at Biryani Blues', '🍛', '#e23744', restIds[0], 'home');
    insAd.run('Pizza Party Time', '20% off at Pizza Palace', '🍕', '#f59e0b', restIds[1], 'home');
    insAd.run('Go Gold', 'Free delivery on every order', '👑', '#7c3aed', null, 'home');

    // ---- membership plans ----
    const insPl = db.prepare('INSERT INTO plans (name,price,days,benefits) VALUES (?,?,?,?)');
    const ben = ['Free delivery on every order', 'No platform fee', 'Exclusive member-only coupons (GOLD25)', 'Priority customer support'];
    insPl.run('Gold Monthly', 99, 30, JSON.stringify(ben));
    insPl.run('Gold Quarterly', 249, 90, JSON.stringify(ben));

    // ---- delivery incentives ----
    const insI = db.prepare('INSERT INTO incentives (name,description,min_deliveries,bonus) VALUES (?,?,?,?)');
    insI.run('Daily 5', 'Complete 5 deliveries in a day', 5, 50);
    insI.run('Daily 10', 'Complete 10 deliveries in a day', 10, 150);

    // ---- demo wallet history ----
    db.prepare('INSERT INTO wallet_tx (user_id,type,amount,reason,ref,balance_after) VALUES (?,?,?,?,?,?)').run(demoId, 'credit', 500, 'Welcome bonus', 'seed', 500);

    // ---- historical orders (for analytics / reports) ----
    const itemsByRest = {};
    restIds.forEach((rid) => { itemsByRest[rid] = db.prepare('SELECT * FROM menu_items WHERE restaurant_id=?').all(rid); });
    const restRows = Object.fromEntries(db.prepare('SELECT * FROM restaurants').all().map((r) => [r.id, r]));
    const insOrd = db.prepare(`INSERT INTO orders (user_id,restaurant_id,delivery_partner_id,order_type,status,customer_name,customer_phone,address,lat,lng,distance_km,subtotal,taxable,gst,
      delivery_fee_raw,delivery_fee,platform_fee,coupon_code,coupon_discount,total,payable,payment_method,payment_status,delivery_otp,partner_earning,commission_pct,commission_amount,restaurant_payout,
      prep_time,cancel_reason,cancelled_by,accepted_at,delivered_at,created_at) VALUES (@user_id,@restaurant_id,@partner,'delivery',@status,@cname,@cphone,@address,@lat,@lng,@dist,@subtotal,@taxable,@gst,
      @dfee,@dfee,5,@coupon,@cdisc,@total,@total,@pm,@ps,'1234',@pe,@cpct,@camt,@payout,@prep,@cancel,@cby,@acc,@deliv,@created)`);
    const insOI = db.prepare('INSERT INTO order_items (order_id,item_id,name,veg,price,addons,qty,unit_price,line_total,gst_pct) VALUES (?,?,?,?,?,?,?,?,?,?)');
    const insEv = db.prepare('INSERT INTO order_events (order_id,status,note,created_at) VALUES (?,?,?,?)');
    const insRev = db.prepare('INSERT INTO reviews (order_id,user_id,restaurant_id,delivery_partner_id,rating,delivery_rating,comment,created_at) VALUES (?,?,?,?,?,?,?,?)');
    const comments = ['Tasty food, delivered hot!', 'Great taste and good portion size.', 'Delivery was quick. Loved it.', 'Average experience, food was okay.', 'Packaging could be better.', 'Absolutely delicious, will order again!', 'Superb flavours.', 'A little late but food was fresh.'];
    const coupons = [null, null, null, 'SAVE20', 'WELCOME50'];
    for (let i = 0; i < 150; i++) {
      const rid = pick(restIds), r = restRows[rid], uid = pick(custIds);
      const menu = itemsByRest[rid];
      const n = 1 + Math.floor(rnd() * 3);
      let subtotal = 0, gstRaw = 0; const lines = [];
      for (let k = 0; k < n; k++) {
        const m = pick(menu); const qty = 1 + Math.floor(rnd() * 2);
        const lt = m.price * qty; subtotal += lt; gstRaw += lt * m.gst_pct / 100;
        lines.push([m, qty, lt]);
      }
      const dist = r2(1.5 + rnd() * 8), dfee = r2(20 + 6 * dist), cpn = pick(coupons);
      const cdisc = cpn === 'SAVE20' && subtotal >= 299 ? Math.min(100, r2(subtotal * 0.2)) : (cpn === 'WELCOME50' && subtotal >= 199 ? 50 : 0);
      const taxable = r2(subtotal), gst = r2(gstRaw);
      const total = r2(Math.max(0, taxable + gst + dfee + 5 - cdisc));
      const cancelled = rnd() < 0.08;
      const created = new Date(Date.now() - Math.floor(rnd() * 30 * 86400000) - Math.floor(rnd() * 6) * 3600000);
      const deliv = new Date(created.getTime() + (30 + Math.floor(rnd() * 25)) * 60000);
      const cpct = r.commission_pct, camt = cancelled ? 0 : r2(taxable * cpct / 100);
      const cu = db.prepare('SELECT name,phone FROM users WHERE id=?').get(uid);
      const oid = Number(insOrd.run({
        user_id: uid, restaurant_id: rid, partner: cancelled ? null : p1, status: cancelled ? 'cancelled' : 'delivered',
        cname: cu.name, cphone: cu.phone, address: 'Hyderabad', lat: 17.4486, lng: 78.3908, dist, subtotal: r2(subtotal), taxable, gst, dfee, coupon: cpn && cdisc ? cpn : null, cdisc,
        total, pm: pick(['cod', 'upi', 'card', 'upi']), ps: cancelled ? 'refunded' : 'paid', pe: r2(25 + 7 * dist), cpct, camt, payout: cancelled ? 0 : r2(taxable + gst - camt),
        prep: r.prep_time, cancel: cancelled ? 'Customer changed mind' : null, cby: cancelled ? 'customer' : null, acc: fmt(created), deliv: cancelled ? null : fmt(deliv), created: fmt(created),
      }).lastInsertRowid);
      for (const [m, qty, lt] of lines) insOI.run(oid, m.id, m.name, m.veg, m.price, '[]', qty, m.price, lt, m.gst_pct);
      insEv.run(oid, 'placed', 'Order placed', fmt(created));
      insEv.run(oid, cancelled ? 'cancelled' : 'delivered', cancelled ? 'Cancelled' : 'Delivered', fmt(cancelled ? created : deliv));
      if (!cancelled && rnd() < 0.5) {
        const rating = pick([5, 5, 5, 4, 4, 4, 3, 2]);
        insRev.run(oid, uid, rid, p1, rating, pick([5, 4, 4, 3, 5]), pick(comments), fmt(deliv));
      }
    }
    // one settled settlement for restaurant 1 (orders older than 20 days)
    const cutoff = fmt(new Date(Date.now() - 20 * 86400000));
    const old = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(taxable+gst),0) g, COALESCE(SUM(commission_amount),0) c, COALESCE(SUM(restaurant_payout),0) p FROM orders WHERE restaurant_id=? AND status='delivered' AND created_at<?").get(restIds[0], cutoff);
    if (old.n > 0) {
      const sid = Number(db.prepare("INSERT INTO settlements (restaurant_id,period_from,period_to,orders_count,gross,commission,net,status,reference,paid_at) VALUES (?,?,?,?,?,?,?,'paid','UTR-DEMO-0001',?)")
        .run(restIds[0], '2020-01-01', cutoff.slice(0, 10), old.n, r2(old.g), r2(old.c), r2(old.p), cutoff).lastInsertRowid);
      db.prepare("UPDATE orders SET settlement_id=? WHERE restaurant_id=? AND status='delivered' AND created_at<?").run(sid, restIds[0], cutoff);
    }
    // ratings + partner stats
    db.exec(`UPDATE restaurants SET
      rating_avg = COALESCE((SELECT ROUND(AVG(rating),1) FROM reviews WHERE restaurant_id = restaurants.id), 0),
      rating_count = (SELECT COUNT(*) FROM reviews WHERE restaurant_id = restaurants.id)`);
    db.prepare(`UPDATE delivery_profiles SET total_deliveries=(SELECT COUNT(*) FROM orders WHERE delivery_partner_id=? AND status='delivered'),
      rating_avg=COALESCE((SELECT ROUND(AVG(delivery_rating),1) FROM reviews WHERE delivery_partner_id=?),0),
      rating_count=(SELECT COUNT(*) FROM reviews WHERE delivery_partner_id=?) WHERE user_id=?`).run(p1, p1, p1, p1);
    db.prepare('UPDATE users SET wallet = (SELECT COALESCE(SUM(partner_earning),0) FROM orders WHERE delivery_partner_id=? AND status=\'delivered\') WHERE id=?').run(p1, p1);
  })();
};

module.exports.PERMISSIONS = PERMISSIONS;
module.exports.AREAS_NOTE = AREAS_NOTE;
