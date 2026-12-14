'use strict';

// Conexión con el FTP del hotel y envío de los XML de reserva para FrontHotel.
const fs = require('node:fs/promises');
const path = require('node:path');
const { X509Certificate } = require('node:crypto');
const { Client } = require('basic-ftp');

const ESPERA_MS = 20000;

// El hotel usa un certificado hecho por él mismo. Esta conexión solo lo lee: no envía usuario ni contraseña.
async function leerCertificado(host, puerto) {
    const cliente = new Client(ESPERA_MS);
    try {
        await cliente.connect(host, puerto);
        await cliente.useTLS({ host, rejectUnauthorized: false });
        return cliente.ftp.socket.getPeerCertificate();
    } finally {
        cliente.close();
    }
}

// Confía únicamente en el certificado cuya huella está en FTP_HUELLA, en todas las conexiones.
async function confiarEnHuella(host, puerto, huella) {
    const certificado = await leerCertificado(host, puerto);
    const limpiar = texto => String(texto).replace(/[^0-9a-f]/gi, '').toUpperCase();
    if (limpiar(certificado.fingerprint256) !== limpiar(huella)) {
        throw new Error(`El certificado no coincide con FTP_HUELLA. Huella recibida: ${certificado.fingerprint256}`);
    }
    return {
        ca: new X509Certificate(certificado.raw).toString(),
        // El nombre del certificado no es la IP; la identidad ya la da la huella.
        checkServerIdentity: () => undefined
    };
}

async function conectar(env) {
    const puerto = Number(env.FTP_PORT || 21);
    const seguro = env.FTP_SECURE === 'si';
    const secureOptions = seguro && env.FTP_HUELLA
        ? await confiarEnHuella(env.FTP_HOST, puerto, env.FTP_HUELLA)
        : undefined;
    const cliente = new Client(ESPERA_MS);
    try {
        await cliente.access({ host: env.FTP_HOST, port: puerto, user: env.FTP_USER, password: env.FTP_PASS, secure: seguro, secureOptions });
    } catch (error) {
        cliente.close();
        throw error;
    }
    return cliente;
}

// Como el ejemplo del proveedor: 1749_20003_20260630090952.xml, con la hora de Panamá.
function nombreXml(numero, creada, prefijo = '1749') {
    const partes = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Panama', hourCycle: 'h23',
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
    }).formatToParts(new Date(creada));
    const valor = tipo => partes.find(parte => parte.type === tipo).value;
    const sello = ['year', 'month', 'day', 'hour', 'minute', 'second'].map(valor).join('');
    return `${prefijo}_${numero}_${sello}.xml`;
}

// {numero}.pendiente = falta enviarla al hotel. Solo se marcan las reservas creadas con el envío activo.
async function marcarPendiente(reserva, { carpeta }) {
    await fs.writeFile(path.join(carpeta, `${reserva.numero}.pendiente`), reserva.creada);
}

async function enviarPendientes({ carpeta, env }) {
    let numeros;
    try {
        numeros = (await fs.readdir(carpeta)).filter(nombre => nombre.endsWith('.pendiente')).map(nombre => nombre.slice(0, -10)).sort();
    } catch (error) {
        if (error.code === 'ENOENT') return;
        throw error;
    }
    if (!numeros.length) return;

    let cliente;
    try {
        cliente = await conectar(env);
        for (const numero of numeros) {
            // Un archivo con problemas no debe frenar a los demás.
            try {
                const marca = path.join(carpeta, `${numero}.pendiente`);
                const nombre = nombreXml(numero, await fs.readFile(marca, 'utf8'), env.FTP_PREFIJO || undefined);
                const temporal = nombre.replace(/\.xml$/, '.tmp');
                // Se sube con otro nombre y se renombra al final: FrontHotel nunca ve un archivo a medias.
                await cliente.uploadFrom(path.join(carpeta, `${numero}.xml`), temporal);
                await cliente.rename(temporal, nombre);
                await fs.writeFile(path.join(carpeta, `${numero}.enviado`), nombre);
                await fs.unlink(marca);
            } catch (error) {
                console.error(`Reserva ${numero}: no se pudo enviar al hotel (${error.code || error.message})`);
            }
        }
    } catch (error) {
        console.error(`No se pudo enviar al hotel; quedan pendientes (${error.code || error.message})`);
    } finally {
        if (cliente) cliente.close();
    }
}

/**
 * Envío de reservas al hotel. Solo actúa con FTP_ACTIVO=si.
 * Los envíos van en fila para que un mismo archivo no se suba dos veces a la vez.
 */
function crearEnvioFtp({ carpeta, env }) {
    const activo = env.FTP_ACTIVO === 'si';
    let fila = Promise.resolve();
    const enviar = () => {
        if (!activo) return fila;
        fila = fila.then(() => enviarPendientes({ carpeta, env }))
            .catch(error => console.error(`Error en el envío al hotel (${error.code || error.message})`));
        return fila;
    };
    return {
        activo,
        enviar,
        async agregar(reserva) {
            if (!activo) return;
            await marcarPendiente(reserva, { carpeta });
            enviar();
        }
    };
}

module.exports = { conectar, leerCertificado, nombreXml, crearEnvioFtp };
