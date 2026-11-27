'use strict';

// Español: texto exacto del documento "Página Web - reservas" del hotel.
// Inglés: BORRADOR de traducción, pendiente de que el hotel lo apruebe.
const POLITICA = {
    es: [
        'El cliente podrá cancelar su reserva sin ningún costo hasta 48 horas antes de la fecha de llegada.',
        'En caso de que el cliente no se presente (no-show) y no haya cancelado su reserva dentro del plazo estipulado, se cobrará el equivalente al precio de la primera noche (No Reembolsable).'
    ],
    en: [
        'Guests may cancel their reservation free of charge up to 48 hours before the arrival date.',
        'If the guest does not show up (no-show) and has not cancelled the reservation within the stated period, an amount equivalent to the price of the first night will be charged (Non-Refundable).'
    ]
};

const ACEPTACION = {
    es: 'Acepto las políticas de reserva y cancelación, y confirmo que he leído y aceptado los términos y condiciones establecidos.',
    en: 'I accept the booking and cancellation policies, and I confirm that I have read and accepted the established terms and conditions.'
};

const TELEFONO_CONTACTO = '+507 6617-2196';

module.exports = { POLITICA, ACEPTACION, TELEFONO_CONTACTO };
