'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { calcularTotal, HABITACIONES } = require('../public/precios');
const { construirXmlReserva } = require('../integracion-pms/reserva-xml');

// Longitud máxima de cada campo de texto.
const LIMITES = { nombre: 80, email: 120, telefono: 30, mensaje: 500 };
// Una sola dirección: sin espacios, comas ni punto y coma, para que no se pueda enviar a varias.
const EMAIL = /^[^\s@,;<>()"]+@[^\s@,;<>()"]+\.[^\s@,;<>()"]{2,}$/;

// Si alguien escribe un número de tarjeta en un campo libre, no debe guardarse ni enviarse.
function ocultarTarjetas(texto) {
    return texto.replace(/\d(?:[ .-]?\d){12,18}/g, '[número oculto]');
}

function texto(valor, maximo) {
    const limpio = typeof valor === 'string' ? valor.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim() : '';
    return ocultarTarjetas(limpio).slice(0, maximo);
}

function esFechaReal(valor) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
    const fecha = new Date(`${valor}T00:00:00Z`);
    return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor;
}

// Copia solo los campos permitidos: cualquier otro (por ejemplo numeroTarjeta) se descarta.
function limpiarDatos(entrada) {
    const e = entrada && typeof entrada === 'object' ? entrada : {};
    return {
        idioma: e.idioma === 'en' ? 'en' : 'es',
        habitacion: texto(e.habitacion, 30),
        checkin: texto(e.checkin, 10),
        checkout: texto(e.checkout, 10),
        personas: texto(String(e.personas ?? ''), 2),
        personasAdicionales: texto(String(e.personasAdicionales ?? ''), 2),
        nombre: texto(e.nombre, LIMITES.nombre),
        email: texto(e.email, LIMITES.email),
        telefono: texto(e.telefono, LIMITES.telefono),
        mensaje: texto(e.mensaje, LIMITES.mensaje),
        tarjetaMarca: texto(e.tarjetaMarca, 10),
        tarjetaUltimos4: texto(e.tarjetaUltimos4, 4),
        aceptaPoliticas: e.aceptaPoliticas === 'si'
    };
}

function validar(datos) {
    const errores = [];
    if (!datos.aceptaPoliticas) errores.push('politicas');
    if (!EMAIL.test(datos.email)) errores.push('email');
    if (!datos.nombre) errores.push('nombre');
    if (!datos.telefono) errores.push('telefono');
    if (!Object.prototype.hasOwnProperty.call(HABITACIONES, datos.habitacion)) errores.push('habitacion');
    if (!esFechaReal(datos.checkin) || !esFechaReal(datos.checkout)) errores.push('fechas');
    const personas = Number(datos.personas);
    if (!Number.isInteger(personas) || personas < 1) errores.push('personas');
    if (errores.length === 0 && !calcularTotal(datos)) errores.push('personas');
    return errores;
}

function errorDeValidacion(errores) {
    const error = new Error('Datos de reserva inválidos');
    error.errores = errores;
    return error;
}

// Los consecutivos tienen hasta 9 dígitos; así se ignoran las pruebas antiguas de 13 dígitos.
async function siguienteNumero(carpeta, inicial) {
    const usados = (await fs.readdir(carpeta))
        .map(nombre => /^(\d{1,9})\.json$/.exec(nombre))
        .filter(Boolean)
        .map(coincidencia => Number(coincidencia[1]));
    return usados.reduce((siguiente, usado) => Math.max(siguiente, usado + 1), inicial);
}

/**
 * Valida y guarda la reserva (datos y XML para FrontHotel) en una carpeta privada.
 * El número de reserva es un consecutivo (30001, 30002...) y es el Localizer del XML.
 * Se calcula con las reservas guardadas: si se borra la carpeta, los números se repetirían.
 */
async function crearReserva(entrada, { carpeta, ahora = new Date(), numeroInicial = 30001 }) {
    const datos = limpiarDatos(entrada);
    const errores = validar(datos);
    if (errores.length) throw errorDeValidacion(errores);

    await fs.mkdir(carpeta, { recursive: true });
    for (let numero = await siguienteNumero(carpeta, numeroInicial); ; numero += 1) {
        let xml;
        try {
            xml = construirXmlReserva(datos, { ahora, localizer: String(numero) });
        } catch (error) {
            throw errorDeValidacion(error.errores || ['datos']);
        }
        const reserva = {
            numero: String(numero),
            creada: ahora.toISOString(),
            estado: 'pendiente de confirmación',
            datos,
            precio: calcularTotal(datos)
        };
        try {
            // 'wx' falla si el número ya existe: así dos reservas nunca se pisan.
            await fs.writeFile(path.join(carpeta, `${numero}.json`), JSON.stringify(reserva, null, 2), { flag: 'wx' });
        } catch (error) {
            if (error.code === 'EEXIST') continue;
            throw error;
        }
        await fs.writeFile(path.join(carpeta, `${numero}.xml`), xml, 'utf8');
        return reserva;
    }
}

async function guardarEstadoCorreo(reserva, envio, { carpeta }) {
    const archivo = path.join(carpeta, `${reserva.numero}.json`);
    await fs.writeFile(archivo, JSON.stringify({ ...reserva, correo: envio }, null, 2));
}

module.exports = { crearReserva, guardarEstadoCorreo, limpiarDatos, validar, ocultarTarjetas, texto, EMAIL };
