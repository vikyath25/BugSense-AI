// BugSense AI — Live VS Code Demo Script
// Click the Play icon in the top-right editor bar (or run "BugSense AI: Run Active JS File")
// Uncomment one bug scenario below and run to see live AI triage & developer auto-assignment!

function processCheckout(cart) {
  console.log('Processing checkout for cart...');
  // Real runtime TypeError (auto-assigns to Shreesha - Checkout/Pricing)
  const totalPrice = cart.items[0].price * 1.18;
  return totalPrice;
}

function verifyAuthToken(token) {
  console.log('Verifying JWT auth token...');
  // Real runtime ReferenceError (auto-assigns to Vinay - Auth/JWT)
  return token === jwtSigningSecret;
}

function connectDatabase() {
  console.log('Running MongoDB schema query...');
  // Real database error (auto-assigns to Vikki - Database/Mongo)
  throw new Error('MongoServerSelectionError: database schema query timeout on users collection');
}

// Trigger Scenario 1 (Checkout bug):
processCheckout({ items: [] });

// Trigger Scenario 2 (Auth bug - comment out Scenario 1 and uncomment below):
// verifyAuthToken('eyJhbGciOiJIUzI1NiJ9');

// Trigger Scenario 3 (Database bug - comment out Scenarios 1 & 2 and uncomment below):
// connectDatabase();
