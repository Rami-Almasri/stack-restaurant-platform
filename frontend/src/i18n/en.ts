/** English strings. Keys are grouped by area; Arabic in ar.ts must provide the same keys. */
export const en = {
  brand: { tagline: 'Build it your way.' },
  nav: { menu: 'Menu', build: 'Build your own', offers: 'Offers', about: 'Our story', contact: 'Contact', account: 'Account', signIn: 'Sign in', cart: 'Cart', orders: 'My orders', search: 'Search', kitchen: 'Kitchen', admin: 'Admin', driver: 'Deliveries', skip: 'Skip to content', language: 'العربية', theme: 'Toggle dark mode' },
  common: {
    loading: 'Loading…', retry: 'Try again', save: 'Save', saving: 'Saving…', cancel: 'Cancel', delete: 'Delete', edit: 'Edit', close: 'Close', back: 'Back',
    confirm: 'Confirm', remove: 'Remove', add: 'Add', apply: 'Apply', yes: 'Yes', no: 'No', search: 'Search', all: 'All', none: 'None', or: 'or',
    kcal: '{n} kcal', minutes: '{n} min', free: 'Free', from: 'From {price}', total: 'Total', subtotal: 'Subtotal', discount: 'Discount',
    delivery: 'Delivery', tax: 'Tax', taxIncluded: 'Tax included', quantity: 'Quantity', notes: 'Notes', optional: 'Optional', required: 'Required',
    networkError: 'You seem to be offline. Your build is safe — we\'ll keep it until you\'re back.', somethingWrong: 'Something went wrong.',
    notFound: 'We couldn\'t find that page.', goHome: 'Back to home', viewAll: 'View all', learnMore: 'Learn more', copy: 'Copy link', copied: 'Link copied',
  },
  status: { closed: 'Currently closed', open: 'Open now', opensAt: 'Opens {time}', notAccepting: 'Not taking orders right now' },
  diet: { vegetarian: 'Vegetarian', vegan: 'Vegan', halal: 'Halal', spicy: 'Spicy', gluten_free: 'Gluten-free', low_calorie: 'Low calorie', high_protein: 'High protein' },
  badge: { popular: 'Popular', new: 'New', featured: 'Chef\'s pick', customizable: 'Build it', soldOut: 'Sold out', lowStock: 'Almost gone' },
  home: {
    heroTitle: 'Build it your way.', heroSubtitle: 'Pick every layer. Watch it stack. We cook it exactly like that.',
    ctaBuild: 'Build your burger', ctaMenu: 'See the menu', featured: 'Chef\'s picks', popular: 'Most ordered', categories: 'What are you craving?',
    howTitle: 'You\'re the chef', how1: 'Choose your base', how2: 'Stack your layers', how3: 'We cook it, you track it',
    reviewsTitle: 'From verified guests', storyTitle: 'Our story', hoursTitle: 'Opening hours', findUs: 'Find us', offersTitle: 'This week\'s offers',
  },
  menu: {
    title: 'Menu', searchPlaceholder: 'Search burgers, sauces, ingredients…', filters: 'Filters', dietary: 'Dietary', allergens: 'Leave out allergens',
    maxCalories: 'Max calories', maxPrice: 'Max price', sort: 'Sort', sortDefault: 'Recommended', sortPriceAsc: 'Price: low to high', sortPriceDesc: 'Price: high to low',
    sortCalories: 'Lightest first', sortPopular: 'Most popular', noResults: 'Nothing matches those filters.', clearFilters: 'Clear filters', results: '{n} items',
    buildThis: 'Build this', addToCart: 'Add to cart', unavailable: 'Unavailable',
  },
  product: { ingredients: 'What\'s inside', allergens: 'Allergens', nutrition: 'Nutrition', reviews: 'Reviews', noReviews: 'No reviews yet.', related: 'Goes well with', startBuilding: 'Customize & order', prepTime: 'Ready in about {n} min', allergenNote: 'Our kitchen handles common allergens; we can\'t guarantee any item is free from cross-contact.', protein: 'Protein', carbs: 'Carbs', fat: 'Fat' },
  builder: {
    title: 'Build your {name}', yourCreation: 'Your creation', startOver: 'Start over', startOverConfirm: 'Reset to the original recipe?', surprise: 'Surprise me', tryThis: 'Keep this one',
    chefBuild: 'Use chef\'s build', addToCart: 'Add to cart', updateCart: 'Update item', added: 'Added to your cart', share: 'Share', save: 'Save', saveName: 'Name your creation',
    saved: 'Saved to your creations', layers: 'Layers', dragHint: 'Drag to reorder', rotate: 'Rotate', rotateLeft: 'Rotate left', rotateRight: 'Rotate right',
    autoRotate: 'Auto-rotate', ingredientCount: 'Your creation has {n} ingredients', ready: 'Your creation is ready', next: 'Next', previous: 'Back', review: 'Review',
    searchIngredients: 'Search ingredients', included: 'Included', unavailable: 'Currently unavailable', fixedLayer: 'Stays in place', chooseOne: 'Choose 1',
    chooseUpTo: 'Choose up to {n}', chooseAtLeast: 'Choose at least {n}', freeExtra: '{n} extra free', notes: 'Notes for the kitchen', notesPlaceholder: 'e.g. extra toasted, cut in half',
    oneAway: 'One more topping makes it a full stack.', issuesTitle: 'Before you add this:', combineSlot: 'Customize {slot}', sharedBy: 'Built by {name}', sharedTitle: 'Look what someone built',
    steps: { size: 'Size', base: 'Base', protein: 'Protein', cheese: 'Cheese', toppings: 'Toppings', sauce: 'Sauce', extras: 'Extras', preparation: 'Prep', drink: 'Flavour', side: 'Side', review: 'Review' },
  },
  cart: {
    title: 'Your cart', empty: 'Your cart is empty', emptyHint: 'Nothing stacked yet. Start with a burger and make it yours.', checkout: 'Checkout', continue: 'Continue shopping',
    duplicate: 'Duplicate', saveLater: 'Save for later', moveToCart: 'Move to cart', savedForLater: 'Saved for later', coupon: 'Promo code', couponApply: 'Apply',
    minimum: 'Add {amount} more to reach the minimum order.', fixItem: 'This item needs your attention', editItem: 'Edit build', itemCount: '{n} items',
  },
  checkout: {
    title: 'Checkout', howToGet: 'How would you like it?', delivery: 'Delivery', pickup: 'Pickup', dine_in: 'Dine-in', table: 'Table {n}', when: 'When?', asap: 'As soon as possible',
    schedule: 'Schedule for later', contact: 'Your details', name: 'Full name', phone: 'Phone', email: 'Email', address: 'Delivery address', savedAddresses: 'Saved addresses',
    newAddress: 'New address', line1: 'Street & number', building: 'Building', floor: 'Floor', apartment: 'Apartment', city: 'City', instructions: 'Delivery instructions',
    zone: 'Delivery area', payment: 'Payment', cash: 'Cash on delivery', cashPickup: 'Pay at the counter', stripe: 'Card (secure checkout)', notes: 'Order notes',
    placeOrder: 'Place order · {total}', placing: 'Placing your order…', closedSchedule: 'We\'re closed right now — schedule your order for when we open.', summary: 'Order summary', useMyLocation: 'Use my location',
  },
  order: {
    title: 'Order #{number}', thanks: 'Thank you, {name}!', received: 'We\'ve got your order.', track: 'Track order', eta: 'Estimated {time}', receipt: 'Receipt', cancel: 'Cancel order',
    cancelConfirm: 'Cancel this order?', reorder: 'Order again', live: 'Live updates on', polling: 'Updating every few seconds', payNow: 'Complete payment',
    paymentPending: 'Waiting for payment confirmation…', paymentFailed: 'Payment didn\'t go through. You can try again.', review: 'Rate your meal',
    statuses: { pending: 'Order received', confirmed: 'Restaurant confirmed', preparing: 'Preparing', ready: 'Ready', out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled', rejected: 'Not accepted', refunded: 'Refunded', ready_pickup: 'Ready for pickup', completed: 'Completed' },
  },
  account: {
    title: 'Your account', profile: 'Profile', addresses: 'Addresses', orders: 'Orders', creations: 'Saved creations', favorites: 'Favorites', notifications: 'Notifications', privacy: 'Privacy',
    signIn: 'Sign in', signUp: 'Create account', signOut: 'Sign out', email: 'Email', password: 'Password', confirmPassword: 'Confirm password', name: 'Full name', phone: 'Phone',
    forgot: 'Forgot password?', resetTitle: 'Reset your password', sendLink: 'Send reset link', newPassword: 'New password', noAccount: 'New here?', haveAccount: 'Already have an account?',
    marketing: 'Send me offers and news (optional)', prefs: 'Notification preferences', prefEmail: 'Email updates', prefPush: 'Push notifications', prefWhatsapp: 'WhatsApp updates',
    exportData: 'Download my data', deleteAccount: 'Delete my account', deleteConfirm: 'This permanently deletes your account. Enter your password to confirm.',
    noOrders: 'No orders yet.', noCreations: 'No saved creations yet. Build something you love and save it.', noFavorites: 'No favorites yet.', noAddresses: 'No saved addresses.',
    makeDefault: 'Make default', default: 'Default', home: 'Home', work: 'Work', other: 'Other', verifyEmail: 'Please verify your email address.', resend: 'Resend email',
  },
  consent: { title: 'Cookies', text: 'We use essential cookies to run the site and, with your OK, anonymous analytics to improve the builder.', accept: 'Accept analytics', decline: 'Essential only' },
  footer: { rights: 'All rights reserved.', privacy: 'Privacy', terms: 'Terms', refunds: 'Refunds', deliveryPolicy: 'Delivery policy', faq: 'FAQ', help: 'Help' },
} as const;

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
export type Dictionary = Widen<typeof en>;
