import * as communityFeedbackService from '../services/communityFeedbackService.js'

export async function create(req, res) {
  res.status(201).json({ data: await communityFeedbackService.createCommunityFeedback(req.body, req) })
}

export async function list(req, res) {
  res.json(await communityFeedbackService.listCommunityFeedback(req.query))
}

export async function reply(req, res) {
  res.json({ data: await communityFeedbackService.replyToCommunityFeedback(req.params.id, req.body, req) })
}
