import * as askService from './ask.service.js';
import * as documents from './documents.service.js';

export async function ask(req, res) {
  res.json(await askService.ask(req.user, req.body));
}

export async function escalate(req, res) {
  res.status(201).json(await askService.escalate(req.user, req.body));
}

export async function listDocuments(req, res) {
  res.json(await documents.list(req.user, req.valid.query));
}

export async function uploadDocument(req, res) {
  res.status(201).json({ document: await documents.upload(req.user, req.file, req.body) });
}

export async function reindexDocument(req, res) {
  res.json({ document: await documents.reindex(req.user, req.valid.params.id) });
}
