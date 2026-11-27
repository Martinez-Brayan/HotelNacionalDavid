'use strict';

// Pruebas del envío de reservas. No envían correos ni se conectan a ningún sitio externo.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { calcularTotal } = require('../public/precios');
const { crearServidor } = require('./web');
const { crearReserva } = require('./reservas');
const { enviarCorreos, leerConfigCorreo } = require('./correo');
const { POLITICA, ACEPTACION } = require('./textos');

const raiz = path.join(__dirname, '..');
const datosTemporales = fs.mkdtempSync(path.join(os.tmpdir(), 'reservas-prueba-'));
const dia = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

const reserva = {
    idioma: 'es', habitacion: 'deluxe-doble', checkin: dia(10), checkout: dia(12),
    personas: '2', personasAdicionales: '1', nombre: 'PRUEBA <b>Huesped</b>', email: 'huesped@prueba.local',
    telefono: '6000-0000', mensaje: 'mi tarjeta es 4111 1111 1111 1111', aceptaPoliticas: 'si',
    tarjetaMarca: 'visa', tarjetaUltimos4: '1111', numeroTarjeta: '4111111111111111', vencimiento: '12/30'
};

const pruebas = [];
const prueba = (nombre, fn) => pruebas.push([nombre, fn]);

prueba('total: 2 noches, 1 persona adicional, 10%', () => {
    const p = calcularTotal(reserva);
    assert.deepStrictEqual([p.noches, p.porNoche, p.total, p.primeraNoche], [2, 120, 264, 132]);
});
prueba('total: la Jr. Suite Doble incluye 3 personas', () => {
    assert.strictEqual(calcularTotal({ ...reserva, habitacion: 'jr-suite-doble' }).porNoche, 135);
});
prueba('total: no calcula si se supera la capacidad', () => {
    assert.strictEqual(calcularTotal({ ...reserva, habitacion: 'deluxe-king' }), null);
});
prueba('textos de política iguales en la página y en el servidor', () => {
    const html = fs.readFileSync(path.join(raiz, 'public', 'index.html'), 'utf8');
    const traducciones = fs.readFileSync(path.join(raiz, 'public', 'translation.js'), 'utf8');
    for (const parrafo of [...POLITICA.es, ACEPTACION.es]) assert.ok(html.includes(parrafo), parrafo);
    for (const parrafo of [...POLITICA.en, ACEPTACION.en]) assert.ok(traducciones.includes(parrafo), parrafo);
});
prueba('modo smtp sin destinatario del hotel no envía', () => {
    const config = leerConfigCorreo({ MODO_CORREO: 'smtp', SMTP_HOST: 'x', SMTP_USER: 'u', SMTP_PASS: 'p' });
    assert.deepStrictEqual(config.faltan, ['CORREO_HOTEL']);
});

async function conServidor(fn) {
    const servidor = crearServidor({ raiz, env: { CARPETA_DATOS: datosTemporales, CORREO_HOTEL: 'hotel@prueba.local' } });
    await new Promise(listo => servidor.listen(0, '127.0.0.1', listo));
    try {
        await fn(`http://127.0.0.1:${servidor.address().port}`);
    } finally {
        servidor.closeAllConnections();
        servidor.close();
    }
}
const enviar = (base, cuerpo) => fetch(`${base}/api/reservas`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo)
});

prueba('reserva completa: se guarda, genera XML y los dos correos, sin número de tarjeta', () => conServidor(async base => {
    const respuesta = await enviar(base, reserva);
    const resultado = await respuesta.json();
    assert.strictEqual(respuesta.status, 201);
    assert.deepStrictEqual(resultado.correo, { hotel: true, huesped: true });
    const leer = (carpeta, nombre) => fs.readFileSync(path.join(datosTemporales, carpeta, nombre), 'utf8');
    const n = resultado.numero;
    const archivos = [
        leer('reservas', `${n}.json`), leer('reservas', `${n}.xml`),
        leer('correos', `${n}-hotel.html`), leer('correos', `${n}-huesped.html`),
        leer('correos', `${n}-hotel.eml`), leer('correos', `${n}-huesped.eml`)
    ];
    for (const contenido of archivos) assert.ok(!/4111[ -]?1111[ -]?1111/.test(contenido), 'aparece el número de tarjeta');
    const [, xml, hotel, huesped] = archivos;
    assert.ok(xml.includes(`<Localizer>${n}</Localizer>`));
    assert.ok(hotel.includes('terminada en 1111'));
    assert.ok(!huesped.includes('1111 (') && !huesped.includes('mi tarjeta'));
    assert.ok(huesped.includes('pendiente de confirmación') && huesped.includes(POLITICA.es[1]));
    assert.ok(!hotel.includes('<b>Huesped</b>'), 'el HTML del huésped no se escapó');
}));
prueba('numeración: consecutiva desde 30001, sin repetir con envíos a la vez', async () => {
    const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'numeros-prueba-'));
    try {
        fs.writeFileSync(path.join(carpeta, '1795792521832.json'), '{}'); // prueba antigua, se ignora
        const primera = await crearReserva(reserva, { carpeta });
        assert.strictEqual(primera.numero, '30001');
        const varias = await Promise.all([1, 2, 3].map(() => crearReserva(reserva, { carpeta })));
        assert.deepStrictEqual(varias.map(r => r.numero).sort(), ['30002', '30003', '30004']);
        assert.strictEqual((await crearReserva(reserva, { carpeta, numeroInicial: 40000 })).numero, '40000');
    } finally {
        fs.rmSync(carpeta, { recursive: true, force: true });
    }
});
prueba('rechaza: sin aceptar política, fecha pasada, varios correos, fecha imposible', () => conServidor(async base => {
    for (const cambio of [{ aceptaPoliticas: '' }, { checkin: dia(-3) }, { email: 'a@b.com,c@d.com' }, { checkin: '2027-02-31', checkout: '2027-03-05' }]) {
        const respuesta = await enviar(base, { ...reserva, ...cambio });
        assert.strictEqual(respuesta.status, 400, JSON.stringify(cambio));
    }
}));
prueba('freno: el sexto envío seguido se rechaza', () => conServidor(async base => {
    let ultimo;
    for (let i = 0; i < 6; i += 1) ultimo = await enviar(base, { ...reserva, aceptaPoliticas: '' });
    assert.strictEqual(ultimo.status, 429);
}));
prueba('si el correo falla, no se lanza error', async () => {
    const guardada = { numero: '1', datos: { ...reserva, personasAdicionales: '1' }, precio: calcularTotal(reserva) };
    const original = console.error;
    console.error = () => {};
    try {
        const resultado = await enviarCorreos(guardada, {
            config: { modo: 'smtp', hotel: ['h@prueba.local'], remitente: 'w@prueba.local' },
            transporte: { sendMail: async () => { throw new Error('sin conexión'); } }
        });
        assert.deepStrictEqual([resultado.hotel, resultado.huesped], [false, false]);
    } finally {
        console.error = original;
    }
});
prueba('no se pueden descargar archivos privados', () => conServidor(async base => {
    for (const ruta of ['/.env', '/app.js', '/%2e%2e/package.json', '/..%5capp.js', '/%2e%2e%2fservidor%2fweb.js']) {
        assert.strictEqual((await fetch(base + ruta)).status, 404, ruta);
    }
    assert.strictEqual((await fetch(`${base}/`)).status, 200);
    assert.strictEqual((await fetch(`${base}/precios.js`)).status, 200);
}));

(async () => {
    let fallos = 0;
    for (const [nombre, fn] of pruebas) {
        try {
            await fn();
            console.log('OK   ', nombre);
        } catch (error) {
            fallos += 1;
            console.log('FALLA', nombre, '->', error.message);
        }
    }
    fs.rmSync(datosTemporales, { recursive: true, force: true });
    console.log(`${pruebas.length - fallos}/${pruebas.length} pruebas correctas`);
    process.exitCode = fallos ? 1 : 0;
})();
