okay, weird bug just deleted my entire prompt but oh well. here I go writing it again:

really good job. just a few things:

some of pizza venedik's category images seem to be broken. I had to push before you were completely done so perhaps you were going to fix them. make sure they're all correct.

the admin pages should be at /[slug]/admin now. and their passwords in the db rather than the env

I didn't ask you to add staff but nice dude I like it a lot. nice surprise. just a few things:

Mutfak only needs to see until Mutfakta Hazır, it shouldn't need to see anything from Servis Edildi and the later stages.

the optimistic UI seems to be mostly good. just a few issues: it sometimes flickers back to the old state before the request succeeds and becomes the correct state again.

the optimistic ui doesn't seem to be present in the siparişler tab? or at least not on the Zayi, Sil, İkram part. make sure everything is using optimistic UI.

I would like some caching, because when we for example first go to the siparişler tab, we end up seeing all tables empty before it correctly fetches from the db and shows the right orders. We are going to need client side caching for that tho rather than server side, can we do that? I believe the library we are using for optimistic UI (was it Tanstack query or React query?) also allows us to do this.
