const mongoose = require('mongoose');
const envConfig = require('../config/env.config');
const AppLog = require('../models/appLog.model');
const appLogService = require('../services/appLog.service');

async function testAppLogs() {
  try {
    await mongoose.connect(envConfig.mongoUri);
    console.log('Connected to DB for App Log API testing.');

    // Mock Express request (unauthenticated)
    const mockUnauthReq = {
      headers: {
        'x-forwarded-for': '192.168.1.50',
        'user-agent': 'MakefieldApp/1.0.4 (iPhone15,2; iOS 17.4)',
      },
      ip: '192.168.1.50',
      user: null,
    };

    // Mock Express request (authenticated)
    const mockUserId = new mongoose.Types.ObjectId();
    const mockAuthReq = {
      headers: {
        'x-forwarded-for': '10.0.0.12',
        'user-agent': 'MakefieldApp/1.0.4 (Android 14; Pixel 8)',
      },
      ip: '10.0.0.12',
      user: {
        _id: mockUserId,
      },
    };

    console.log('\n--- TEST 1: Record log with only mandatory user_id ---');
    const log1 = await appLogService.recordLog(mockUnauthReq, {
      user_id: 125,
    });

    console.log('Successfully recorded single log with ID:', log1._id);
    if (log1.user_id !== 125 || log1.event !== null || log1.error !== null) {
      throw new Error('Only user_id log field mismatch');
    }

    console.log('\n--- TEST 2: Record Bluetooth error log with event, user_id, timestamp, error ---');
    const log2 = await appLogService.recordLog(mockAuthReq, {
      event: 'BLUETOOTH_CONNECTION_ERROR',
      user_id: 125,
      timestamp: '2026-11-27T10:08:25.000Z',
      error: {
        errorCode: 1001,
        name: 'BleTimeoutException',
        message: 'GATT connection timed out after 10000ms',
        device: {
          macAddress: 'AA:BB:CC:11:22:33',
          serviceUuid: '0000ffe0-0000-1000-8000-00805f9b34fb',
        },
      },
    });

    console.log('Successfully recorded log with ID:', log2._id);
    if (log2.user_id !== 125 || log2.event !== 'BLUETOOTH_CONNECTION_ERROR' || log2.error?.errorCode !== 1001 || !(log2.timestamp instanceof Date)) {
      throw new Error('Log should preserve user_id, event, timestamp, and full third-party error JSON');
    }

    console.log('\n--- TEST 3: Record batch of logs (mixed optional fields) ---');
    const batchRes = await appLogService.recordLog(mockAuthReq, {
      logs: [
        {
          user_id: 125,
        },
        {
          user_id: 125,
          event: 'BLE_DISCONNECT',
          error: { status: 8, message: 'Connection terminated by peer' },
        },
      ],
    });

    console.log(`Successfully ingested batch of ${batchRes.count} logs.`);
    if (batchRes.count !== 2) throw new Error('Batch count mismatch');

    console.log('\n--- TEST 4: Query logs with filters ---');
    const queryRes = await appLogService.getLogs({
      event: 'BLUETOOTH_CONNECTION_ERROR',
      limit: 10,
    });

    console.log(`Found ${queryRes.pagination.totalRecords} logs matching event=BLUETOOTH_CONNECTION_ERROR`);
    if (queryRes.logs.length === 0) throw new Error('Expected at least 1 log matching filter');
    console.log('Sample retrieved log:', {
      id: queryRes.logs[0]._id,
      event: queryRes.logs[0].event,
      user_id: queryRes.logs[0].user_id,
      error: queryRes.logs[0].error,
    });

    console.log('\n--- TEST 5: Get log by ID ---');
    const fetchedLog = await appLogService.getLogById(log1._id);
    if (fetchedLog._id.toString() !== log1._id.toString()) throw new Error('ID mismatch');
    console.log('Successfully retrieved log by ID:', fetchedLog._id);

    console.log('\n--- TEST 6: Check DB collection indexes (including TTL) ---');
    const indexes = await AppLog.collection.indexes();
    console.log('AppLog Collection Indexes:');
    indexes.forEach((idx) => {
      console.log(`  - ${idx.name}: ${JSON.stringify(idx.key)} (expireAfterSeconds: ${idx.expireAfterSeconds})`);
    });

    // Cleanup test logs
    await AppLog.deleteMany({
      _id: {
        $in: [
          log1._id,
          log2._id,
          ...batchRes.logs.map((l) => l._id),
        ],
      },
    });
    console.log('\nCleaned up test logs.');

    console.log('\n=============================================');
    console.log('APPLICATION LOG API TESTS PASSED SUCCESSFULLY!');
    console.log('=============================================');
  } catch (err) {
    console.error('TEST FAILED:', err);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    process.exit(0);
  }
}

testAppLogs();

