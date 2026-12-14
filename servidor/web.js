'use strict';

const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { crearReserva, guardarEstadoCorreo } = require('./reservas');
const { enviarCorreos, enviarContacto, leerConfigCorreo } = require('./correo');
const { crearContacto } = require('./contacto');
const { crearEnvioFtp } = require('./ftp');

const MAXIMO_BYTES = 20000;
const VENTANA_MS = 10 * 60 * 1000;
const REINTENTO_FTP_MS = 10 * 60 * 1000;
const TIPOS = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml', '.ico': 'image/x-icon'
};

// Freno contra envíos masivos. Si el hosting no informa la IP, todos comparten un cupo más amplio.
function crearLimitador() {
    const registro = new Map();
    return function permitido(req) {
        const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
        const maximo = ip ? 5 : 30;
        const ahora = Date.now();
        const recientes = (registro.get(ip) || []).filter(momento => ahora - momento < VENTANA_MS);
        if (recientes.length >= maximo) return false;
        recientes.push(ahora);
        registro.set(ip, recientes);
        if (registro.size > 5000) registro.clear();
        return true;
    };
}

function responder(res, estado, cuerpo) {
    res.writeHead(estado, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(cuerpo));
}

async function leerJson(req) {
    const partes = [];
    let bytes = 0;
    for await (const parte of req) {
        bytes += parte.length;
        if (bytes > MAXIMO_BYTES) throw new Error('demasiado grande');
        partes.push(parte);
    }
    return JSON.parse(Buffer.concat(partes).toString('utf8'));
}

async function atenderArchivo(req, res, carpetaPublica) {
    let ruta;
    try {
        ruta = decodeURIComponent(new URL(req.url, 'http://local').pathname);
    } catch {
        res.writeHead(400).end();
        return;
    }
    if (ruta.endsWith('/')) ruta += 'index.html';
    const archivo = path.resolve(carpetaPublica, `.${ruta}`);
    const tipo = TIPOS[path.extname(archivo).toLowerCase()];
    if (!archivo.startsWith(carpetaPublica + path.sep) || !tipo) {
        res.writeHead(404).end('No encontrado');
        return;
    }
    try {
        const contenido = await fs.readFile(archivo);
        res.writeHead(200, { 'Content-Type': tipo, 'X-Content-Type-Options': 'nosniff' });
        res.end(req.method === 'HEAD' ? undefined : contenido);
    } catch {
        res.writeHead(404).end('No encontrado');
    }
}

function crearServidor({ raiz, env = process.env }) {
    const carpetaPublica = path.join(raiz, 'public');
    const carpetaDatos = path.resolve(raiz, env.CARPETA_DATOS || 'datos');
    const carpetas = { reservas: path.join(carpetaDatos, 'reservas'), correos: path.join(carpetaDatos, 'correos'), contactos: path.join(carpetaDatos, 'contactos') };
    const config = leerConfigCorreo(env);
    const permitido = crearLimitador();
    const permitidoContacto = crearLimitador();
    const ftp = crearEnvioFtp({ carpeta: carpetas.reservas, env });
    const inicial = Number(env.LOCALIZER_INICIAL);
    const numeroInicial = Number.isInteger(inicial) && inicial > 0 ? inicial : undefined;

    // Devuelve el formulario recibido, o responde el rechazo y devuelve null.
    async function recibirFormulario(req, res, limite) {
        const rechazar = (estado, cuerpo) => { responder(res, estado, cuerpo); return null; };
        if (!String(req.headers['content-type'] || '').startsWith('application/json')) return rechazar(415, { ok: false });
        if (!limite(req)) return rechazar(429, { ok: false, motivo: 'limite' });
        let entrada;
        try {
            entrada = await leerJson(req);
        } catch {
            return rechazar(400, { ok: false });
        }
        // Campo trampa: una persona no lo ve, así que solo lo llenan los robots.
        if (!entrada || entrada.sitioWeb) return rechazar(400, { ok: false });
        return entrada;
    }

    async function atenderContacto(req, res) {
        const entrada = await recibirFormulario(req, res, permitidoContacto);
        if (!entrada) return;
        let contacto;
        try {
            contacto = await crearContacto(entrada, { carpeta: carpetas.contactos });
        } catch (error) {
            if (error.errores) return responder(res, 400, { ok: false, errores: error.errores });
            console.error(`No se pudo guardar el mensaje de contacto (${error.code || error.message})`);
            return responder(res, 500, { ok: false });
        }
        const enviado = await enviarContacto(contacto, { config, carpeta: carpetas.correos });
        return responder(res, enviado ? 201 : 502, { ok: enviado });
    }

    async function atenderReserva(req, res) {
        const entrada = await recibirFormulario(req, res, permitido);
        if (!entrada) return;

        let reserva;
        try {
            reserva = await crearReserva(entrada, { carpeta: carpetas.reservas, numeroInicial });
        } catch (error) {
            if (error.errores) return responder(res, 400, { ok: false, errores: error.errores });
            console.error(`No se pudo guardar la reserva (${error.code || error.message})`);
            return responder(res, 500, { ok: false });
        }

        // Desde aquí la reserva ya está guardada: un fallo de FTP o de correo no la anula.
        // El envío al hotel no hace esperar al huésped.
        try {
            await ftp.agregar(reserva);
        } catch (error) {
            console.error(`Reserva ${reserva.numero}: no se pudo marcar para enviar (${error.code})`);
        }
        const envio = await enviarCorreos(reserva, { config, carpeta: carpetas.correos });
        try {
            await guardarEstadoCorreo(reserva, envio, { carpeta: carpetas.reservas });
        } catch (error) {
            console.error(`Reserva ${reserva.numero}: no se anotó el estado del correo (${error.code})`);
        }
        return responder(res, 201, {
            ok: true,
            numero: reserva.numero,
            correo: { hotel: envio.hotel, huesped: envio.huesped }
        });
    }

    const servidor = http.createServer((req, res) => {
        const ruta = req.url.split('?')[0];
        let tarea;
        const formulario = { '/api/reservas': atenderReserva, '/api/contacto': atenderContacto }[ruta];
        if (formulario) {
            tarea = req.method === 'POST' ? formulario(req, res) : Promise.resolve(responder(res, 405, { ok: false }));
        } else if (req.method === 'GET' || req.method === 'HEAD') {
            tarea = atenderArchivo(req, res, carpetaPublica);
        } else {
            tarea = Promise.resolve(res.writeHead(405).end());
        }
        tarea.catch(error => {
            console.error(`Error inesperado (${error.code || error.message})`);
            if (!res.headersSent) responder(res, 500, { ok: false });
        });
    });

    if (ftp.activo) {
        // Reintenta lo que no se haya podido entregar, al arrancar y cada cierto tiempo.
        ftp.enviar();
        const reintento = setInterval(ftp.enviar, REINTENTO_FTP_MS);
        reintento.unref();
        servidor.on('close', () => clearInterval(reintento));
    }
    return servidor;
}

module.exports = { crearServidor };
