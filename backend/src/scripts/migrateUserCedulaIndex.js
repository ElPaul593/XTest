require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const mongoose = require('mongoose');
require('../models/userModel');

async function findDuplicateCedulas(collection) {
  return collection.aggregate([
    { $match: { cedula: { $type: 'string' } } },
    { $group: { _id: '$cedula', count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $count: 'duplicateValues' }
  ]).toArray();
}

async function main() {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error('Define MONGO_URI o MONGODB_URI en backend/.env.');

  const apply = process.argv.includes('--apply');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });

  try {
    const collection = mongoose.connection.collection('users');
    const indexes = await collection.indexes();
    const cedulaIndex = indexes.find((index) => index.key?.cedula === 1);
    const duplicates = await findDuplicateCedulas(collection);

    if (duplicates.length > 0) {
      throw new Error('Hay cédulas duplicadas; no se modificó ningún índice.');
    }

    if (cedulaIndex?.unique && cedulaIndex?.sparse) {
      console.log('El índice único sparse de cédula ya está correcto. No se requieren cambios.');
      return;
    }

    if (cedulaIndex && !cedulaIndex.unique) {
      throw new Error('El índice de cédula no es único; se requiere revisión manual y no se modificó.');
    }

    const missingCedula = await collection.countDocuments({ cedula: { $exists: false } });
    console.log(`Índice actual: ${cedulaIndex?.name || 'no existe'}; unique=${Boolean(cedulaIndex?.unique)}, sparse=${Boolean(cedulaIndex?.sparse)}.`);
    console.log(`Cuentas sin cédula que deben quedar fuera del índice: ${missingCedula}.`);

    if (!apply) {
      console.log('Simulación: no se modificó la base. Para aplicar el cambio ejecuta: npm run migrate:user-cedula-index -- --apply');
      return;
    }

    if (cedulaIndex) await collection.dropIndex(cedulaIndex.name);
    try {
      await collection.createIndex(
        { cedula: 1 },
        { unique: true, sparse: true, name: 'cedula_1' }
      );
    } catch (error) {
      if (cedulaIndex) {
        await collection.createIndex(
          { cedula: 1 },
          { unique: true, name: cedulaIndex.name }
        );
      }
      throw error;
    }

    console.log('Índice único sparse de cédula creado. Las cuentas sin cédula ya no bloquean nuevos pasaportes.');
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('No se pudo migrar el índice de cédula:', error.message);
    process.exitCode = 1;
  });
}
