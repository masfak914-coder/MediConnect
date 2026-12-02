import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { onCall } from 'firebase-functions/v2/https';

import { appointmentHandlers } from './booking';

initializeApp();
const booking = appointmentHandlers(getFirestore());

export const listDoctorAvailability = onCall((request) => booking.listDoctorAvailability(request.auth?.uid, request.data));
export const createAppointment = onCall((request) => booking.createAppointment(request.auth?.uid, request.data));
export const changeAppointment = onCall((request) => booking.changeAppointment(request.auth?.uid, request.data));
