'use strict';

const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { crearReserva, guardarEstadoCorreo } = require('./reservas');
const { enviarCorreos, leerConfigCorreo } = require('./correo');

const MAXIMO_BYTES = 20000;
const VENTANA_MS = 10 * 60 * 1000;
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
    const carpetas = { reservas: path.join(carpetaDatos, 'reservas'), correos: path.join(carpetaDatos, 'correos') };
    const config = leerConfigCorreo(env);
    const permitido = crearLimitador();
    const inicial = Number(env.LOCALIZER_INICIAL);
    const numeroInicial = Number.isInteger(inicial) && inicial > 0 ? inicial : undefined;

    async function atenderReserva(req, res) {
        if (!String(req.headers['content-type'] || '').startsWith('application/json')) {
            return responder(res, 415, { ok: false });
        }
        if (!permitido(req)) return responder(res, 429, { ok: false, motivo: 'limite' });

        let entrada;
        try {
            entrada = await leerJson(req);
        } catch {
            return responder(res, 400, { ok: false });
        }
        // Campo trampa: una persona no lo ve, así que solo lo llenan los robots.
        if (entrada && entrada.sitioWeb) return responder(res, 400, { ok: false });

        let reserva;
        try {
            reserva = await crearReserva(entrada, { carpeta: carpetas.reservas, numeroInicial });
        } catch (error) {
            if (error.errores) return responder(res, 400, { ok: false, errores: error.errores });
            console.error(`No se pudo guardar la reserva (${error.code || error.message})`);
            return responder(res, 500, { ok: false });
        }

        // Desde aquí la reserva ya está guardada: un fallo de correo no la anula.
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

    return http.createServer((req, res) => {
        const ruta = req.url.split('?')[0];
        let tarea;
        if (ruta === '/api/reservas') {
            tarea = req.method === 'POST' ? atenderReserva(req, res) : Promise.resolve(responder(res, 405, { ok: false }));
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
}

module.exports = { crearServidor };
