import { test, expect } from '@playwright/test';

test.describe('Data Setup for Screenshots', () => {
  test('Populate test data via IndexedDB', async ({ page }) => {
    await page.goto('/?test=true');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);

    // Add test data directly to IndexedDB
    await page.evaluate(async () => {
      const db = (window as any).db;
      if (!db) return;

      const userId = 'test-user-id';
      const generateUUID = () => crypto.randomUUID();

      // Add 2 venues
      await db.venues.bulkAdd([
        {
          id: generateUUID(),
          userId,
          name: 'The Bicycle Casino',
          address: '730 Eastern Ave',
          phone: '562-806-7000',
          currency: 'USD',
          isArchived: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        {
          id: generateUUID(),
          userId,
          name: 'Hollywood Park Casino',
          address: '3883 W Century Blvd',
          phone: '310-330-2800',
          currency: 'USD',
          isArchived: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ]);

      // Add 2 game configs
      await db.gameConfigs.bulkAdd([
        {
          id: generateUUID(),
          userId,
          gameFamily: 'holdem',
          bettingStructure: 'no_limit',
          stakes: [1, 2],
          isArchived: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        {
          id: generateUUID(),
          userId,
          gameFamily: 'holdem',
          bettingStructure: 'no_limit',
          stakes: [2, 5],
          isArchived: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ]);

      // Get the venue and game config IDs
      const venues = await db.venues.where('userId').equals(userId).toArray();
      const gameConfigs = await db.gameConfigs.where('userId').equals(userId).toArray();

      // Add 5 sessions
      const sessions = [];
      for (let i = 1; i <= 5; i++) {
        const startDate = new Date(2024, 0, i + 1, 18, 0);
        const endDate = new Date(2024, 0, i + 1, 21, 0);
        sessions.push({
          id: generateUUID(),
          userId,
          venueId: venues[0].id,
          gameConfigId: gameConfigs[0].id,
          kind: 'cash',
          buyIns: [{ amount: 100 * i, timestamp: startDate.toISOString() }],
          cashOut: 100 * i + 50,
          startedAt: startDate.toISOString(),
          endedAt: endDate.toISOString(),
          notes: `Test session ${i}`,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
      await db.sessions.bulkAdd(sessions);

      // Add 2 fees
      await db.financialTransactions.bulkAdd([
        {
          id: generateUUID(),
          userId,
          type: 'membership',
          amount: 5000, // $50 in cents
          venueId: venues[0].id,
          occurredAt: '2024-01-15T12:00:00Z',
          notes: 'Test membership',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        {
          id: generateUUID(),
          userId,
          type: 'time_purchase',
          amount: 2000, // $20 in cents
          venueId: venues[0].id,
          occurredAt: '2024-01-16T12:00:00Z',
          notes: 'Test time purchase',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ]);
    });

    // Reload to see the data
    await page.goto('/?test=true');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);
  });
});
