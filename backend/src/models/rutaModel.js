const mongoose = require('mongoose');

const RutaSchema = new mongoose.Schema({
  name: { type: String, required: true },
  from: { type: String, required: true },
  to: { type: String, required: true },
  seats: { type: Number, required: true, default: 40 },
  price: { type: Number, required: true, min: 3, max: 20 },
  duration: { type: String, required: true },
  horaSalida: { type: String, default: '08:00' },
  salidas: [{
    fecha: { type: String, required: true },
    horaSalida: { type: String, required: true },
    activo: { type: Boolean, default: true }
  }],
  polyline: { type: String, default: null },
  duracionEstimada: { type: Number, default: null },
  mapNoDisponible: { type: Boolean, default: false },
  mapNoDisponibleAt: { type: Date, default: null },
  // Trayecto calculado entre terminales (ver services/mapsService.js, MAP_VERSION).
  // Las rutas antiguas no tienen estos campos y se tratan como versión 1.
  mapVersion: { type: Number, default: null },
  terminalSalida: {
    nombre: { type: String },
    direccion: { type: String },
    lat: { type: Number },
    lng: { type: Number }
  },
  terminalLlegada: {
    nombre: { type: String },
    direccion: { type: String },
    lat: { type: Number },
    lng: { type: Number }
  },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Ruta', RutaSchema);
