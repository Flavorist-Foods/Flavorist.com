export interface AdversarialTestCase {
  name: string;
  path: string;
  operation: 'create' | 'update' | 'delete' | 'get' | 'list';
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: AdversarialTestCase[] = [
  {
    name: '1. Unauthenticated Product Create',
    path: '/products/evil-burger',
    operation: 'create',
    auth: null,
    payload: { id: 'evil-burger', name: 'Evil Burger' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Spoofed Unverified Email Admin',
    path: '/products/zinger-burger',
    operation: 'update',
    auth: { uid: 'attacker-1', email: 'microsoftreward74025@gmail.com', email_verified: false },
    payload: { prices: { base: 1 } },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Self-Assigned Admin Escalation',
    path: '/admins/attacker-1',
    operation: 'create',
    auth: { uid: 'attacker-1', email: 'random@example.com', email_verified: true },
    payload: { uid: 'attacker-1', email: 'random@example.com', role: 'admin', addedBy: 'attacker-1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Shadow Field Injection on Create',
    path: '/categories/drinks',
    operation: 'create',
    auth: { uid: 'admin-1', email: 'microsoftreward74025@gmail.com', email_verified: true },
    payload: { id: 'drinks', name: 'Drinks', sortOrder: 6, ghostField: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Shadow Update Modifying Immutable ID',
    path: '/categories/pizza',
    operation: 'update',
    auth: { uid: 'admin-1', email: 'microsoftreward74025@gmail.com', email_verified: true },
    payload: { id: 'hijacked', name: 'Pizza', sortOrder: 1 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Resource Poisoning Oversized Document ID',
    path: `/products/${'a'.repeat(140)}`,
    operation: 'create',
    auth: { uid: 'admin-1', email: 'microsoftreward74025@gmail.com', email_verified: true },
    payload: { id: 'a'.repeat(140), name: 'Oversized' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Value Poisoning Oversized Description',
    path: '/products/test-item',
    operation: 'create',
    auth: { uid: 'admin-1', email: 'microsoftreward74025@gmail.com', email_verified: true },
    payload: { id: 'test-item', desc: 'x'.repeat(600) },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Value Poisoning Invalid Price Type',
    path: '/products/zinger-burger',
    operation: 'update',
    auth: { uid: 'admin-1', email: 'microsoftreward74025@gmail.com', email_verified: true },
    payload: { prices: { base: -99 } },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Orphaned Category Reference',
    path: '/products/orphan-item',
    operation: 'create',
    auth: { uid: 'admin-1', email: 'microsoftreward74025@gmail.com', email_verified: true },
    payload: { id: 'orphan-item', cat: 'nonexistent-cat' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Unbounded Array Attack',
    path: '/products/array-item',
    operation: 'create',
    auth: { uid: 'admin-1', email: 'microsoftreward74025@gmail.com', email_verified: true },
    payload: { id: 'array-item', included: Array.from({ length: 25 }, (_, i) => `item-${i}`) },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Client-Forged Timestamp',
    path: '/settings/main',
    operation: 'update',
    auth: { uid: 'admin-1', email: 'microsoftreward74025@gmail.com', email_verified: true },
    payload: { freeDelivery: false, updatedAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. PII Listing Scrape on Admins',
    path: '/admins',
    operation: 'list',
    auth: { uid: 'user-1', email: 'customer@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '13. Non-Admin Order List Scrape',
    path: '/orders',
    operation: 'list',
    auth: { uid: 'user-1', email: 'customer@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '14. Customer Order Status Shortcut Attack',
    path: '/orders/999001',
    operation: 'create',
    auth: null,
    payload: { id: '999001', status: 'Delivered', paymentMethod: 'Cash on Delivery', total: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '15. Cross-Customer Profile Read Attack',
    path: '/customers/customer-b',
    operation: 'get',
    auth: { uid: 'customer-a', email: 'a@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '16. Cross-Customer Profile List Scrape',
    path: '/customers',
    operation: 'list',
    auth: { uid: 'customer-a', email: 'a@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '17. Cross-Customer Order Spoofing Attack',
    path: '/orders/999002',
    operation: 'create',
    auth: { uid: 'customer-a', email: 'a@example.com', email_verified: true },
    payload: { id: '999002', customerId: 'customer-b', status: 'New', paymentMethod: 'Cash on Delivery' },
    expected: 'PERMISSION_DENIED',
  },
];
