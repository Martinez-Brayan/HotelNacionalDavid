'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const nodemailer = require('nodemailer');
const { HABITACIONES } = require('../public/precios');
const { escapeXml: escaparHtml } = require('../integracion-pms/reserva-xml');
const { POLITICA, TELEFONO_CONTACTO } = require('./textos');

const dinero = valor => `$${valor.toFixed(2)}`;
const fechaLegible = iso => iso.split('-').reverse().join('/');

const ETIQUETAS = {
    es: {
        numero: 'Número de reserva', estado: 'Estado', pendiente: 'Solicitud recibida, pendiente de confirmación',
        habitacion: 'Habitación', llegada: 'Llegada', salida: 'Salida', noches: 'Noches', personas: 'Personas',
        porNoche: 'Precio por noche', impuesto: 'Impuesto (10%)', total: 'Total estimado', politica: 'Política de cancelación'
    },
    en: {
        numero: 'Booking number', estado: 'Status', pendiente: 'Request received, pending confirmation',
        habitacion: 'Room', llegada: 'Check-in', salida: 'Check-out', noches: 'Nights', personas: 'Guests',
        porNoche: 'Price per night', impuesto: 'Tax (10%)', total: 'Estimated total', politica: 'Cancellation policy'
    }
};

function filasReserva(reserva, idioma) {
    const { datos, precio } = reserva;
    const t = ETIQUETAS[idioma];
    const habitacion = HABITACIONES[datos.habitacion];
    return [
        [t.numero, reserva.numero],
        [t.estado, t.pendiente],
        [t.habitacion, idioma === 'en' ? habitacion.nombreEn : habitacion.nombre],
        [t.llegada, fechaLegible(datos.checkin)],
        [t.salida, fechaLegible(datos.checkout)],
        [t.noches, String(precio.noches)],
        [t.personas, String(Number(datos.personas) + Number(datos.personasAdicionales || 0))],
        [t.porNoche, dinero(precio.porNoche)],
        [t.impuesto, dinero(precio.impuesto)],
        [t.total, dinero(precio.total)]
    ];
}

function armarMensaje(titulo, introduccion, filas, tituloPolitica, politica, despedida) {
    const texto = [
        titulo, '', introduccion, '',
        ...filas.map(([etiqueta, valor]) => `${etiqueta}: ${valor}`),
        '', `${tituloPolitica}:`, ...politica, '', despedida
    ].join('\n');

    const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#1c2a2d">
<h2 style="color:#0d3b3f">${escaparHtml(titulo)}</h2>
<p>${escaparHtml(introduccion)}</p>
<table cellpadding="6" style="border-collapse:collapse">
${filas.map(([etiqueta, valor]) => `<tr><td style="border:1px solid #dccdb1"><b>${escaparHtml(etiqueta)}</b></td><td style="border:1px solid #dccdb1">${escaparHtml(valor)}</td></tr>`).join('\n')}
</table>
<h3>${escaparHtml(tituloPolitica)}</h3>
${politica.map(parrafo => `<p>${escaparHtml(parrafo)}</p>`).join('\n')}
<p>${escaparHtml(despedida)}</p>
</body></html>`;

    return { text: texto, html };
}

// Correo para el hotel, siempre en español.
function correoHotel(reserva) {
    const { datos, precio } = reserva;
    const marcas = { visa: 'Visa', mastercard: 'Mastercard' };
    const filas = [
        ...filasReserva(reserva, 'es'),
        ['Primera noche con impuesto', dinero(precio.primeraNoche)],
        ['Nombre', datos.nombre],
        ['Email', datos.email],
        ['Teléfono / WhatsApp', datos.telefono],
        ['Mensaje', datos.mensaje || '(sin mensaje)'],
        ['Tarjeta', datos.tarjetaUltimos4
            ? `${marcas[datos.tarjetaMarca] || ''} terminada en ${datos.tarjetaUltimos4} (solo validación)`.trim()
            : '(sin datos)']
    ];
    return {
        subject: `Nueva reserva web ${reserva.numero} - ${datos.nombre}`,
        ...armarMensaje('Nueva solicitud de reserva', 'Se recibió esta solicitud desde la página web.',
            filas, 'Política aceptada por el huésped', POLITICA.es,
            'Falta confirmar la disponibilidad con el huésped.')
    };
}

// Correo para el huésped, en su idioma. No repite su mensaje libre ni datos de tarjeta.
function correoHuesped(reserva) {
    const idioma = reserva.datos.idioma;
    const en = idioma === 'en';
    return {
        subject: en
            ? `Hotel Nacional David - Booking request ${reserva.numero}`
            : `Hotel Nacional David - Solicitud de reserva ${reserva.numero}`,
        ...armarMensaje(
            'Hotel Nacional David',
            en
                ? `Dear ${reserva.datos.nombre}, we have received your booking request. It is not confirmed yet.`
                : `Estimado/a ${reserva.datos.nombre}, hemos recibido su solicitud de reserva. Aún no está confirmada.`,
            filasReserva(reserva, idioma),
            ETIQUETAS[idioma].politica,
            POLITICA[idioma],
            en
                ? `We will contact you to confirm. Questions: WhatsApp ${TELEFONO_CONTACTO}.`
                : `Nos pondremos en contacto para confirmar. Consultas: WhatsApp ${TELEFONO_CONTACTO}.`
        )
    };
}

function leerConfigCorreo(env) {
    const modo = env.MODO_CORREO === 'smtp' ? 'smtp' : 'prueba';
    const hotel = String(env.CORREO_HOTEL || '').split(',').map(c => c.trim()).filter(Boolean);
    const puerto = Number(env.SMTP_PORT || 465);
    const config = {
        modo,
        hotel,
        remitente: env.CORREO_REMITENTE || env.SMTP_USER || 'reservasweb@hotelnacionaldavid.com',
        smtp: {
            host: env.SMTP_HOST,
            port: puerto,
            secure: puerto === 465,
            auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
            connectionTimeout: 10000,
            greetingTimeout: 10000,
            socketTimeout: 20000
        }
    };
    if (modo === 'smtp') {
        // Sin destinatario por defecto: así una prueba nunca llega al hotel por descuido.
        const faltan = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'CORREO_HOTEL'].filter(nombre => !env[nombre]);
        if (faltan.length) config.faltan = faltan;
    } else if (!config.hotel.length) {
        config.hotel = ['hotel@prueba.local'];
    }
    return config;
}

function crearTransporte(config) {
    if (config.modo === 'prueba') return nodemailer.createTransport({ streamTransport: true, buffer: true });
    if (config.faltan) {
        return { sendMail: async () => { throw new Error(`Faltan variables de correo: ${config.faltan.join(', ')}`); } };
    }
    return nodemailer.createTransport(config.smtp);
}

/**
 * Envía los dos correos. Nunca lanza error: devuelve qué salió bien y qué no.
 * En modo prueba no envía nada; guarda cada correo como .eml y .html en `carpeta`.
 */
async function enviarCorreos(reserva, { config, carpeta, transporte = crearTransporte(config) }) {
    const remitente = { name: 'Hotel Nacional David', address: config.remitente };
    const mensajes = {
        hotel: { from: remitente, to: config.hotel, replyTo: reserva.datos.email, ...correoHotel(reserva) },
        huesped: { from: remitente, to: reserva.datos.email, replyTo: config.hotel[0], ...correoHuesped(reserva) }
    };

    const resultado = { modo: config.modo, hotel: false, huesped: false };
    await Promise.all(Object.entries(mensajes).map(async ([destino, mensaje]) => {
        try {
            const info = await transporte.sendMail(mensaje);
            if (config.modo === 'prueba') {
                await fs.mkdir(carpeta, { recursive: true });
                const base = path.join(carpeta, `${reserva.numero}-${destino}`);
                await fs.writeFile(`${base}.eml`, info.message);
                await fs.writeFile(`${base}.html`, mensaje.html.replace('<body', '<head><meta charset="utf-8"></head><body'), 'utf8');
            }
            resultado[destino] = true;
        } catch (error) {
            // Sin datos del huésped en el registro.
            console.error(`Reserva ${reserva.numero}: falló el correo al ${destino} (${error.code || error.message})`);
        }
    }));
    return resultado;
}

// Mensaje del formulario de contacto, para el hotel. Devuelve true si salió; nunca lanza error.
async function enviarContacto(contacto, { config, carpeta, transporte = crearTransporte(config) }) {
    const { datos } = contacto;
    const filas = [
        ['Nombre', datos.nombre],
        ['Email', datos.email],
        ['Teléfono / WhatsApp', datos.telefono],
        ['Asunto', datos.asunto || '(sin asunto)'],
        ['Mensaje', datos.mensaje]
    ];
    const html = `<!doctype html><html><body style="font-family:Arial,sans-serif">
<h2>Mensaje desde la página web</h2>
${filas.map(([etiqueta, valor]) => `<p><b>${escaparHtml(etiqueta)}:</b> ${escaparHtml(valor)}</p>`).join('\n')}
</body></html>`;
    try {
        const info = await transporte.sendMail({
            from: { name: 'Hotel Nacional David', address: config.remitente },
            to: config.hotel,
            replyTo: datos.email,
            subject: `Contacto web - ${datos.asunto || datos.nombre}`,
            text: filas.map(([etiqueta, valor]) => `${etiqueta}: ${valor}`).join('\n'),
            html
        });
        if (config.modo === 'prueba') {
            await fs.mkdir(carpeta, { recursive: true });
            await fs.writeFile(path.join(carpeta, `contacto-${contacto.numero}.eml`), info.message);
        }
        return true;
    } catch (error) {
        console.error(`Contacto ${contacto.numero}: falló el correo (${error.code || error.message})`);
        return false;
    }
}

module.exports = { enviarCorreos, enviarContacto, leerConfigCorreo, correoHotel, correoHuesped };
