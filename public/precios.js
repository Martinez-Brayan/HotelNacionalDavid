// Tarifas y cálculo del total. Lo usan la página y el servidor, para que nunca den cifras distintas.
// Fuente: documento "PAGINA WEB modificaciones" del hotel (tarifas) e impuesto del 10%.
(function (raiz) {
    const IMPUESTO = 0.10;
    const PERSONA_ADICIONAL = 25;

    // tarifa: por noche, sin impuesto. base: personas incluidas. max: capacidad.
    const HABITACIONES = {
        'habitacion-doble': { nombre: 'Habitación Doble', nombreEn: 'Double Room', tarifa: 95, base: 2, max: 2 },
        'deluxe-king': { nombre: 'Deluxe King', nombreEn: 'Deluxe King', tarifa: 95, base: 2, max: 2 },
        'deluxe-doble': { nombre: 'Deluxe Doble', nombreEn: 'Deluxe Double', tarifa: 95, base: 2, max: 4 },
        'jr-suite-king': { nombre: 'Jr. Suite King', nombreEn: 'Jr. Suite King', tarifa: 135, base: 2, max: 2 },
        'jr-suite-doble': { nombre: 'Jr. Suite Doble', nombreEn: 'Jr. Suite Double', tarifa: 135, base: 3, max: 4 },
        'pool-side-king': { nombre: 'Pool Side King', nombreEn: 'Pool Side King', tarifa: 150, base: 2, max: 2 },
        'pool-side-doble': { nombre: 'Pool Side Doble', nombreEn: 'Pool Side Double', tarifa: 150, base: 2, max: 4 },
        'master-suite': { nombre: 'Master Suite', nombreEn: 'Master Suite', tarifa: 200, base: 5, max: 5 }
    };
    // Valores usados por la página en inglés (index-en.html).
    HABITACIONES['double-room'] = HABITACIONES['habitacion-doble'];
    HABITACIONES['deluxe-double'] = HABITACIONES['deluxe-doble'];
    HABITACIONES['jr-suite-double'] = HABITACIONES['jr-suite-doble'];
    HABITACIONES['pool-side-double'] = HABITACIONES['pool-side-doble'];

    function contarNoches(checkin, checkout) {
        const dias = (Date.parse(checkout) - Date.parse(checkin)) / 86400000;
        return Number.isInteger(dias) && dias > 0 ? dias : 0;
    }

    const redondear = valor => Math.round((valor + Number.EPSILON) * 100) / 100;

    // Devuelve null si faltan datos para calcular.
    function calcularTotal({ habitacion, checkin, checkout, personas, personasAdicionales }) {
        const h = Object.prototype.hasOwnProperty.call(HABITACIONES, habitacion) ? HABITACIONES[habitacion] : null;
        const noches = contarNoches(checkin, checkout);
        const total = Number(personas || 0) + Number(personasAdicionales || 0);
        if (!h || !noches || !Number.isInteger(total) || total < 1 || total > h.max) return null;

        const adicionales = Math.max(0, total - h.base);
        const porNoche = h.tarifa + adicionales * PERSONA_ADICIONAL;
        const subtotal = porNoche * noches;
        return {
            noches,
            adicionales,
            porNoche: redondear(porNoche),
            subtotal: redondear(subtotal),
            impuesto: redondear(subtotal * IMPUESTO),
            total: redondear(subtotal * (1 + IMPUESTO)),
            primeraNoche: redondear(porNoche * (1 + IMPUESTO))
        };
    }

    const api = { HABITACIONES, IMPUESTO, PERSONA_ADICIONAL, contarNoches, calcularTotal };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else raiz.PreciosHotel = api;
})(typeof window !== 'undefined' ? window : globalThis);
