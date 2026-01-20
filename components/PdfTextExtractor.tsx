import React, { useState } from 'react';
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerSrc;

const PdfTextExtractor: React.FC = () => {
    const [fileName, setFileName] = useState('');
    const [status, setStatus] = useState<'idle' | 'loading' | 'error' | 'done'>('idle');
    const [errorMessage, setErrorMessage] = useState('');
    const [extractedText, setExtractedText] = useState('');

    const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) {
            return;
        }

        setFileName(file.name);
        setStatus('loading');
        setErrorMessage('');
        setExtractedText('');

        try {
            const arrayBuffer = await file.arrayBuffer();
            const pdf = await getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
            let fullText = '';

            for (let pageIndex = 1; pageIndex <= pdf.numPages; pageIndex += 1) {
                const page = await pdf.getPage(pageIndex);
                const content = await page.getTextContent();
                const pageText = content.items
                    .map(item => {
                        if ('str' in item) {
                            return item.str;
                        }
                        return '';
                    })
                    .join(' ')
                    .replace(/\s+/g, ' ')
                    .trim();

                if (pageText) {
                    fullText += `${pageText}\n\n`;
                }
            }

            setExtractedText(fullText.trim());
            setStatus('done');
        } catch (error) {
            console.error('Error extracting PDF text:', error);
            setStatus('error');
            setErrorMessage('No se pudo extraer el texto. Revisa que el archivo sea un PDF válido.');
        }
    };

    const handleCopy = async () => {
        if (!extractedText) {
            return;
        }

        try {
            await navigator.clipboard.writeText(extractedText);
        } catch (error) {
            console.error('Error copying text:', error);
        }
    };

    const handleClear = () => {
        setFileName('');
        setStatus('idle');
        setErrorMessage('');
        setExtractedText('');
    };

    return (
        <div className="space-y-4">
            <div className="flex flex-col gap-3">
                <input
                    type="file"
                    accept="application/pdf"
                    onChange={handleFileChange}
                    className="block w-full text-sm text-gray-700 file:mr-4 file:rounded-none file:border-0 file:bg-black file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-gray-800"
                />
                {fileName && <p className="text-sm text-gray-600">Archivo seleccionado: {fileName}</p>}
                {status === 'loading' && <p className="text-sm text-gray-600">Extrayendo texto del PDF...</p>}
                {status === 'error' && <p className="text-sm text-red-600">{errorMessage}</p>}
            </div>
            <div>
                <label className="block text-sm font-semibold text-black mb-2">Texto extraído</label>
                <textarea
                    value={extractedText}
                    readOnly
                    rows={8}
                    className="w-full p-3 bg-gray-100 text-black placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-black resize-y"
                    placeholder="El texto extraído aparecerá aquí para que lo puedas copiar y pegar."
                />
            </div>
            <div className="flex flex-wrap gap-3">
                <button
                    type="button"
                    onClick={handleCopy}
                    className="bg-black text-white py-2 px-4 text-sm font-semibold hover:bg-gray-800 transition-colors"
                    disabled={!extractedText}
                >
                    Copiar texto
                </button>
                <button
                    type="button"
                    onClick={handleClear}
                    className="border border-gray-400 text-gray-700 py-2 px-4 text-sm font-semibold hover:border-black hover:text-black transition-colors"
                    disabled={!fileName && !extractedText}
                >
                    Limpiar
                </button>
            </div>
        </div>
    );
};

export default PdfTextExtractor;
