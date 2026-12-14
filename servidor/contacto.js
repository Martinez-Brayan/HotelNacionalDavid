'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { texto, EMAIL } = require('./reservas');

// Valida el mensaje del formulario de contacto y lo guarda, para no perderlo si el correo falla.
async function crearContacto(entrada, { carpeta, ahora = new Date() }) {
    const datos = {
        nombre: texto(entrada.nombre, 80),
        email: texto(entrada.email, 120),
        telefono: texto(entrada.telefono, 30),
        asunto: texto(entrada.asunto, 120),
        mensaje: texto(entrada.mensaje, 1000)
    };
    const errores = ['nombre', 'telefono', 'mensaje'].filter(campo => !datos[campo]);
    if (!EMAIL.test(datos.email)) errores.push('email');
    if (errores.length) {
        const error = new Error('Mensaje de contacto inválido');
        error.errores = errores;
        throw error;
    }
    const contacto = { numero: String(ahora.getTime()), creado: ahora.toISOString(), datos };
    await fs.mkdir(carpeta, { recursive: true });
    await fs.writeFile(path.join(carpeta, `${contacto.numero}.json`), JSON.stringify(contacto, null, 2));
    return contacto;
}

module.exports = { crearContacto };
